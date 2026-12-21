// @vitest-environment jsdom

// docs/specs/013-workspace/explorer-file-drop.md: the drop zone over the pane, the folder targets, where a drop lands,
// and the upload list with its progress, Retry and Close.
import {
  configure,
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DroppedFileOutcome } from '@/lib/explorer-file-drop/open-dropped-file';
import { DOCUMENT_DRAG_MIME } from '@/components/panels/explorer-drag-mime';
import { ExplorerProvider } from '../ExplorerContext';
import type { ExplorerStateValue } from '../useExplorerState';
import { useExplorerDropTarget } from '../useExplorerDropTarget';
import { FILES_NOT_HERE, FileDropProvider, useFileDrop, usePaneFilePlace } from './FileDropContext';
import { FileDropZone } from './FileDropZone';
import { FILE_DROP_LIST_LINGER_MS, UploadList } from './UploadList';
import { UploadListSlot } from './UploadListSlot';
import { FILE_DROP_MAX_FILES, tooManyFiles } from './useFileDropController';

// The send chain settles over several turns; a loaded machine (a coverage run beside others) takes longer than 1 s.
configure({ asyncUtilTimeout: 5_000 });

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
const auth = vi.hoisted(() => ({ offered: false }));
vi.mock('@/lib/auth-config', () => ({ signInOfferedHere: () => auth.offered }));
const toast = vi.hoisted(() => ({
  warning: vi.fn(),
  error: vi.fn(),
  success: vi.fn(),
  info: vi.fn(),
}));
vi.mock('@/hooks/ui/useToast', () => ({ useToast: () => toast }));

function Folder({ id, teamId = null }: { id: string | null; teamId?: string | null }) {
  const drop = useExplorerDropTarget({ teamId, folderId: id });
  return (
    <div data-testid={`folder-${id ?? 'root'}`} data-over={drop.isDragOver} {...drop.handlers}>
      folder
    </div>
  );
}

function Pane({ label, folderId }: { label: string | null; folderId?: string }) {
  usePaneFilePlace(label, folderId);
  return null;
}

const explorer = {
  folders: [{ id: 'f1', name: 'Plans' }],
  documents: [],
  teamDocuments: [],
  moveDocumentTo: vi.fn(),
} as unknown as ExplorerStateValue;

function setUp(outcomes: DroppedFileOutcome[], paneLabel: string | null = 'My Documents') {
  const open = vi.fn(
    async (..._args: unknown[]): Promise<DroppedFileOutcome> =>
      outcomes.shift() ?? { ok: true, documentId: 'dx' },
  );
  const refresh = vi.fn(async () => {});
  render(
    <ExplorerProvider value={explorer}>
      <FileDropProvider ownerId="ada" signedIn refresh={refresh} open={open}>
        <Pane label={paneLabel} />
        <Folder id="f1" />
        <Folder id="t1" teamId="team" />
        <FileDropZone />
        <UploadList />
      </FileDropProvider>
    </ExplorerProvider>,
  );
  return { open, refresh };
}

const files = (...names: string[]) => names.map((n) => new File(['x'], n));
const fileTransfer = (dropped: File[] = []) => ({
  types: ['Files'],
  files: dropped,
  dropEffect: 'none',
});

function dragOverPage() {
  act(() => {
    const enter = new Event('dragenter', { bubbles: true });
    Object.assign(enter, { dataTransfer: fileTransfer() });
    window.dispatchEvent(enter);
  });
}

function dropOnPage(dropped: File[]) {
  const event = new Event('drop', { bubbles: true, cancelable: true });
  Object.assign(event, { dataTransfer: fileTransfer(dropped) });
  act(() => {
    window.dispatchEvent(event);
  });
  return event;
}

beforeEach(() => vi.spyOn(console, 'info').mockImplementation(() => {}));
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('dragging files over the Explorer', () => {
  it('draws the drop zone naming the place in view, and the folder a drag rests on', () => {
    setUp([]);
    expect(screen.queryByTestId('explorer-file-drop-zone')).toBeNull();
    dragOverPage();
    expect(screen.getByRole('status').textContent).toBe('Drop files to add them to My Documents');
    fireEvent.dragOver(screen.getByTestId('folder-f1'), { dataTransfer: fileTransfer() });
    expect(screen.getByTestId('folder-f1').dataset.over).toBe('true');
    expect(screen.getByRole('status').textContent).toBe('Drop files to add them to Plans');
  });

  it('marks the page as taking files once the pane says its place, and not where the view takes none', () => {
    setUp([]);
    expect(document.documentElement.hasAttribute('data-explorer-takes-files')).toBe(true);
    cleanup();
    expect(document.documentElement.hasAttribute('data-explorer-takes-files')).toBe(false);
    setUp([], null);
    expect(document.documentElement.hasAttribute('data-explorer-takes-files')).toBe(false);
  });

  it('offers no team place a file drag', () => {
    setUp([]);
    fireEvent.dragOver(screen.getByTestId('folder-t1'), { dataTransfer: fileTransfer() });
    expect(screen.getByTestId('folder-t1').dataset.over).toBe('false');
  });

  it('says a view that takes no files takes none, and makes nothing of a drop there', () => {
    const { open } = setUp([], null);
    dragOverPage();
    expect(screen.getByRole('status').textContent).toBe(FILES_NOT_HERE);
    const event = dropOnPage(files('a.pdf'));
    expect(event.defaultPrevented).toBe(true);
    expect(open).not.toHaveBeenCalled();
  });

  it('ends the zone when the drag leaves the page', () => {
    setUp([]);
    dragOverPage();
    act(() => {
      const leave = new Event('dragleave', { bubbles: true });
      Object.assign(leave, { dataTransfer: fileTransfer() });
      window.dispatchEvent(leave);
    });
    expect(screen.queryByTestId('explorer-file-drop-zone')).toBeNull();
  });
});

describe('dropping files', () => {
  it('lands a drop on the pane in its place, and one on a folder in that folder', async () => {
    const { open } = setUp([]);
    const event = dropOnPage(files('a.pdf'));
    expect(event.defaultPrevented).toBe(true);
    await waitFor(() => expect(open).toHaveBeenCalledTimes(1));
    expect(open.mock.calls[0]![0]).toMatchObject({ name: 'a.pdf', place: {} });
    fireEvent.drop(screen.getByTestId('folder-f1'), { dataTransfer: fileTransfer(files('b.odt')) });
    await waitFor(() => expect(open).toHaveBeenCalledTimes(2));
    expect(open.mock.calls[1]![0]).toMatchObject({ name: 'b.odt', place: { folderId: 'f1' } });
  });
});

// explorer-file-drop.md "Pasting files": files pasted on the page land as a drop elsewhere on it.
describe('pasting files', () => {
  /** A paste of the files given on `target`, as the browser sends it. */
  function pasteOn(target: EventTarget, pasted: File[]) {
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.assign(event, { clipboardData: { files: pasted } });
    act(() => {
      target.dispatchEvent(event);
    });
    return event;
  }

  it('lands pasted files in the place in view, counted as pasted', async () => {
    const { track } = await import('@/lib/telemetry');
    const { open } = setUp([]);
    const event = pasteOn(document.body, files('a.pdf'));
    expect(event.defaultPrevented).toBe(true);
    await waitFor(() => expect(open).toHaveBeenCalledTimes(1));
    expect(open.mock.calls[0]![0]).toMatchObject({ name: 'a.pdf', place: {} });
    expect(track).toHaveBeenCalledWith('Explorer', 'Imported', 'Paste');
  });

  it('leaves a field its own paste, and a paste of no file to the page', () => {
    const { open } = setUp([]);
    const field = document.createElement('input');
    document.body.append(field);
    expect(pasteOn(field, files('a.pdf')).defaultPrevented).toBe(false);
    expect(pasteOn(document.body, []).defaultPrevented).toBe(false);
    const bare = new Event('paste', { bubbles: true, cancelable: true });
    act(() => {
      document.body.dispatchEvent(bare);
    });
    expect(bare.defaultPrevented).toBe(false);
    expect(open).not.toHaveBeenCalled();
    field.remove();
  });

  it('says a view that takes no files takes none, and a paste of too many is refused whole', () => {
    const { open } = setUp([], null);
    pasteOn(document.body, files('a.pdf'));
    expect(toast.warning).toHaveBeenCalledWith(FILES_NOT_HERE);
    cleanup();
    setUp([]);
    const many = Array.from({ length: FILE_DROP_MAX_FILES + 1 }, (_, at) => `f${at}.pdf`);
    pasteOn(document.body, files(...many));
    expect(toast.warning).toHaveBeenCalledWith(tooManyFiles(FILE_DROP_MAX_FILES + 1));
    expect(open).not.toHaveBeenCalled();
  });
});

describe('the upload list', () => {
  it('lists each file with a progress bar and the batch title, then says they are added', async () => {
    setUp([{ ok: true, documentId: 'd1' }]);
    dropOnPage(files('a.pdf'));
    await waitFor(() => expect(screen.getByText('1 file added')).toBeTruthy());
    const bars = screen.getAllByRole('progressbar');
    expect(bars.map((b) => b.getAttribute('aria-label'))).toEqual(['1 file added', 'a.pdf']);
    expect(bars[1]!.getAttribute('aria-valuenow')).toBe('100');
    expect(screen.getByRole('link', { name: 'a.pdf' }).getAttribute('href')).toBe('/document/d1');
  });

  it('keeps a failure with its reason and retries it', async () => {
    const { open } = setUp([
      { ok: false, reason: 'Not stored.' },
      { ok: true, documentId: 'd1' },
    ]);
    dropOnPage(files('a.pdf'));
    await waitFor(() => expect(screen.getByText('Not stored.')).toBeTruthy());
    expect(screen.getByText('1 file failed')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Retry a.pdf' }));
    await waitFor(() => expect(screen.getByText('1 file added')).toBeTruthy());
    expect(open).toHaveBeenCalledTimes(2);
  });

  it('retries every failure at once', async () => {
    const { open } = setUp([
      { ok: false, reason: 'x' },
      { ok: false, reason: 'y' },
    ]);
    dropOnPage(files('a.pdf', 'b.pdf'));
    await waitFor(() => expect(screen.getByText('2 files failed')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Retry all' }));
    await waitFor(() => expect(open).toHaveBeenCalledTimes(4));
  });

  it('closes on Close, and by itself a while after every file is added', async () => {
    setUp([{ ok: false, reason: 'x' }]);
    dropOnPage(files('a.pdf'));
    await waitFor(() => expect(screen.getByText('1 file failed')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    // The list reads the store through useSyncExternalStore, which subscribes in a passive effect: a click landing
    // before that effect runs (a slow runner) is drawn once the subscription catches up.
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Uploads' })).toBeNull());
    vi.useFakeTimers({ shouldAdvanceTime: true });
    dropOnPage(files('b.pdf'));
    await waitFor(() => expect(screen.getByText('1 file added')).toBeTruthy());
    act(() => {
      vi.advanceTimersByTime(FILE_DROP_LIST_LINGER_MS);
    });
    expect(screen.queryByRole('region', { name: 'Uploads' })).toBeNull();
  });
});
describe('outside the Explorer, and for other drags', () => {
  it('draws nothing and keeps no place without the page controller', () => {
    function Lone() {
      usePaneFilePlace('My Documents', undefined);
      return null;
    }
    const { container } = render(
      <>
        <Lone />
        <FileDropZone />
        <UploadList />
        <UploadListSlot />
      </>,
    );
    expect(container.innerHTML).toBe('');
  });

  it('leaves a drag of anything but files to the page', () => {
    const { open } = setUp([]);
    const text = { types: ['text/plain'], files: [], dropEffect: 'none' };
    for (const type of ['dragenter', 'dragover', 'drop', 'dragleave']) {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.assign(event, { dataTransfer: text });
      act(() => {
        window.dispatchEvent(event);
      });
      expect(event.defaultPrevented).toBe(false);
    }
    expect(screen.queryByTestId('explorer-file-drop-zone')).toBeNull();
    expect(open).not.toHaveBeenCalled();
  });

  it('shows a copy for files over a place, and none over a view that takes none', () => {
    setUp([], null);
    const transfer = fileTransfer();
    const over = new Event('dragover', { bubbles: true, cancelable: true });
    Object.assign(over, { dataTransfer: transfer });
    act(() => {
      window.dispatchEvent(over);
    });
    expect(over.defaultPrevented).toBe(true);
    expect(transfer.dropEffect).toBe('none');
  });
});

describe('a document dragged onto a folder', () => {
  it("moves one of the person's own documents there, and nothing unknown", () => {
    const moveDocumentTo = vi.fn();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const value = {
      ...explorer,
      documents: [{ id: 'd1', folderId: null, ownerId: 'ada' }],
      teamDocuments: [{ id: 'd2', folderId: null, team: { id: 'team' } }],
      moveDocumentTo,
    } as unknown as ExplorerStateValue;
    render(
      <ExplorerProvider value={value}>
        <Folder id="f1" />
      </ExplorerProvider>,
    );
    const target = screen.getByTestId('folder-f1');
    const doc = (id: string) => ({
      types: [DOCUMENT_DRAG_MIME],
      getData: () => id,
      dropEffect: 'none',
    });
    fireEvent.drop(target, { dataTransfer: doc('d1') });
    expect(moveDocumentTo).toHaveBeenCalledWith('d1', { teamId: null, folderId: 'f1' });
    fireEvent.drop(target, { dataTransfer: doc('d2') });
    expect(moveDocumentTo).toHaveBeenCalledTimes(2);
    fireEvent.drop(target, { dataTransfer: doc('gone') });
    expect(warn).toHaveBeenCalledWith('[explorer-drop] unknown document=gone; nothing moved');
    expect(moveDocumentTo).toHaveBeenCalledTimes(2);
  });

  it('moves nothing already there', () => {
    const moveDocumentTo = vi.fn();
    const value = {
      ...explorer,
      documents: [{ id: 'd1', folderId: 'f1', ownerId: 'ada' }],
      moveDocumentTo,
    } as unknown as ExplorerStateValue;
    render(
      <ExplorerProvider value={value}>
        <Folder id="f1" />
      </ExplorerProvider>,
    );
    fireEvent.drop(screen.getByTestId('folder-f1'), {
      dataTransfer: { types: [DOCUMENT_DRAG_MIME], getData: () => 'd1', dropEffect: 'none' },
    });
    expect(moveDocumentTo).not.toHaveBeenCalled();
  });

  it('takes nothing outside the Explorer', () => {
    render(<Folder id="f1" />);
    fireEvent.dragOver(screen.getByTestId('folder-f1'), {
      dataTransfer: {
        types: [DOCUMENT_DRAG_MIME, 'Files'],
        getData: () => 'd1',
        dropEffect: 'none',
      },
    });
    expect(screen.getByTestId('folder-f1').dataset.over).toBe('false');
  });
});
describe('more places', () => {
  it('lands files dropped on My Documents at its root, and on a pane showing a folder in it', async () => {
    const open = vi.fn(async (..._args: unknown[]): Promise<DroppedFileOutcome> => ({
      ok: true,
      documentId: 'd',
    }));
    render(
      <ExplorerProvider value={explorer}>
        <FileDropProvider ownerId="ada" signedIn refresh={vi.fn(async () => {})} open={open}>
          <Pane label="Plans" folderId="f1" />
          <Folder id={null} />
          <Folder id="f9" />
          <FileDropZone />
        </FileDropProvider>
      </ExplorerProvider>,
    );
    dragOverPage();
    fireEvent.dragOver(screen.getByTestId('folder-f9'), { dataTransfer: fileTransfer() });
    expect(screen.getByRole('status').textContent).toBe('Drop files to add them to this folder');
    fireEvent.dragOver(screen.getByTestId('folder-root'), { dataTransfer: fileTransfer() });
    expect(screen.getByRole('status').textContent).toBe('Drop files to add them to My Documents');
    fireEvent.drop(screen.getByTestId('folder-root'), {
      dataTransfer: fileTransfer(files('a.pdf')),
    });
    await waitFor(() => expect(open).toHaveBeenCalledTimes(1));
    expect(open.mock.calls[0]![0]).toMatchObject({ place: {} });
    dropOnPage(files('b.pdf'));
    await waitFor(() => expect(open).toHaveBeenCalledTimes(2));
    expect(open.mock.calls[1]![0]).toMatchObject({ place: { folderId: 'f1' } });
  });

  it('keeps the zone while a drag crosses between elements of the page', () => {
    setUp([]);
    dragOverPage();
    dragOverPage();
    act(() => {
      const leave = new Event('dragleave', { bubbles: true });
      Object.assign(leave, { dataTransfer: fileTransfer() });
      window.dispatchEvent(leave);
    });
    expect(screen.getByTestId('explorer-file-drop-zone')).toBeTruthy();
  });

  it('logs where a document dropped on a team place or a root goes', () => {
    const moveDocumentTo = vi.fn();
    const value = {
      ...explorer,
      documents: [{ id: 'd1', folderId: 'f1', ownerId: 'ada' }],
      moveDocumentTo,
    } as unknown as ExplorerStateValue;
    render(
      <ExplorerProvider value={value}>
        <Folder id={null} />
        <Folder id={null} teamId="team" />
      </ExplorerProvider>,
    );
    const doc = { types: [DOCUMENT_DRAG_MIME], getData: () => 'd1', dropEffect: 'none' };
    const [root, team] = screen.getAllByTestId('folder-root');
    fireEvent.drop(root!, { dataTransfer: doc });
    fireEvent.drop(team!, { dataTransfer: doc });
    expect(moveDocumentTo.mock.calls).toEqual([
      ['d1', { teamId: null, folderId: null }],
      ['d1', { teamId: 'team', folderId: null }],
    ]);
  });
});
// docs/specs/013-workspace/explorer-file-drop.md: a guest whose root drop is kept in This Browser is told so before
// the drop, and the upload list says where the files went.
describe('a guest whose files are kept in This Browser', () => {
  // The pane as ExplorerPane names its root: by where a drop there is kept.
  function RootPane() {
    usePaneFilePlace(useFileDrop()?.rootLabel ?? null, undefined);
    return null;
  }

  function guest(outcomes: DroppedFileOutcome[]) {
    auth.offered = true;
    const open = vi.fn(
      async (..._args: unknown[]): Promise<DroppedFileOutcome> =>
        outcomes.shift() ?? { ok: true, documentId: 'dx' },
    );
    render(
      <ExplorerProvider value={explorer}>
        <FileDropProvider ownerId="ada" signedIn={false} refresh={async () => {}} open={open}>
          <RootPane />
          <Folder id={null} />
          <Folder id="f1" />
          <FileDropZone />
          <UploadList />
        </FileDropProvider>
      </ExplorerProvider>,
    );
  }
  afterEach(() => {
    auth.offered = false;
  });

  it('names This Browser on the pane and the My Documents target, and a folder by its own name', () => {
    guest([]);
    dragOverPage();
    expect(screen.getByRole('status').textContent).toBe('Drop files to add them to This Browser');
    fireEvent.dragOver(screen.getByTestId('folder-root'), { dataTransfer: fileTransfer() });
    expect(screen.getByRole('status').textContent).toBe('Drop files to add them to This Browser');
    fireEvent.dragOver(screen.getByTestId('folder-f1'), { dataTransfer: fileTransfer() });
    expect(screen.getByRole('status').textContent).toBe('Drop files to add them to Plans');
  });

  it('links the summary to This Browser once the batch is added there', async () => {
    guest([{ ok: true, documentId: 'd1' }]);
    dropOnPage(files('a.pdf'));
    await waitFor(() => expect(screen.getByText('1 file added')).toBeTruthy());
    const link = await screen.findByRole('link', { name: 'Open This Browser' });
    expect(link.getAttribute('href')).toBe('/explorer/offline');
  });

  it('offers no such link to someone whose files are kept in LiveDoc', async () => {
    setUp([{ ok: true, documentId: 'd1' }]);
    dropOnPage(files('a.pdf'));
    await waitFor(() => expect(screen.getByText('1 file added')).toBeTruthy());
    expect(screen.queryByRole('link', { name: 'Open This Browser' })).toBeNull();
  });
});

describe('a drop of too many files', () => {
  it('is refused whole and said, on the pane or on a folder', () => {
    const { open } = setUp([]);
    const many = Array.from(
      { length: FILE_DROP_MAX_FILES + 1 },
      (_, i) => new File(['x'], `${i}.pdf`),
    );
    dropOnPage(many);
    expect(toast.warning).toHaveBeenLastCalledWith(tooManyFiles(FILE_DROP_MAX_FILES + 1));
    toast.warning.mockClear();
    fireEvent.drop(screen.getByTestId('folder-f1'), { dataTransfer: fileTransfer(many) });
    expect(toast.warning).toHaveBeenCalledWith(tooManyFiles(FILE_DROP_MAX_FILES + 1));
    expect(open).not.toHaveBeenCalled();
  });

  it('says a view that takes no files takes none', () => {
    setUp([], null);
    dropOnPage(files('a.pdf'));
    expect(toast.warning).toHaveBeenLastCalledWith(FILES_NOT_HERE);
  });
});
describe("the upload list's slot", () => {
  it('draws nothing until a drop lands, then the list', async () => {
    const open = vi.fn(async (..._args: unknown[]): Promise<DroppedFileOutcome> => ({
      ok: true,
      documentId: 'd',
    }));
    render(
      <ExplorerProvider value={explorer}>
        <FileDropProvider ownerId="ada" signedIn refresh={vi.fn(async () => {})} open={open}>
          <Pane label="My Documents" />
          <UploadListSlot />
        </FileDropProvider>
      </ExplorerProvider>,
    );
    expect(screen.queryByRole('region', { name: 'Uploads' })).toBeNull();
    dropOnPage(files('a.pdf'));
    expect(await screen.findByRole('region', { name: 'Uploads' })).toBeTruthy();
  });
});
