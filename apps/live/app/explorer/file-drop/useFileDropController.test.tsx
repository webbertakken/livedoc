// @vitest-environment jsdom

// docs/specs/013-workspace/explorer-file-drop.md "After the drop" and "The upload list": files go one at a time to
// where they were dropped; the list keeps each one's progress and outcome; a settled batch refreshes the list, selects
// its arrivals and draws their previews; a failure is retried in place.
import { configure, act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { track } from '@/lib/telemetry';
import type { DroppedFileOutcome } from '@/lib/explorer-file-drop/open-dropped-file';
import {
  FILE_DROP_MAX_FILES,
  FILE_DROP_NOT_READY,
  FILE_DROP_OWNER_WAIT_MS,
  tooManyFiles,
  useFileDropController,
  type FileDropDeps,
} from './useFileDropController';

// The send chain settles over several turns; a loaded machine (a coverage run beside others) takes longer than 1 s.
configure({ asyncUtilTimeout: 5_000 });

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
const opener = vi.hoisted(() => ({ openDroppedFile: vi.fn() }));
vi.mock('@/lib/explorer-file-drop/open-dropped-file', () => opener);
const auth = vi.hoisted(() => ({ offered: false }));
vi.mock('@/lib/auth-config', () => ({ signInOfferedHere: () => auth.offered }));

const pdf = (name: string, size = 10) => new File([new Uint8Array(size)], name);

type Pending = {
  resolve: (o: DroppedFileOutcome) => void;
  progress: (s: number) => void;
  name: string;
};

function setUp(over: Partial<FileDropDeps> = {}) {
  const pending: Pending[] = [];
  const open = vi.fn(
    (_listed: unknown, file: File, _ctx: unknown, progress: (s: number) => void) =>
      new Promise<DroppedFileOutcome>((resolve) =>
        pending.push({ resolve, progress, name: file.name }),
      ),
  );
  const refresh = vi.fn(async () => {});
  const deps: FileDropDeps = {
    ownerId: 'ada',
    signedIn: true,
    refresh,
    open,
    ...over,
  };
  const hook = renderHook((d: FileDropDeps) => useFileDropController(d), { initialProps: deps });
  return { hook, pending, open, refresh, deps };
}

const entries = (h: ReturnType<typeof setUp>['hook']) =>
  h.result.current.queue.entries.map((e) => `${e.file.name}:${e.state}`);

// The first drop loads the store's module graph (a dynamic import): load it once here, so that cost (over a second,
// several on a loaded machine) never counts against the first test's own time.
beforeAll(async () => {
  await import('./file-drop-store');
});
beforeEach(() => vi.spyOn(console, 'info').mockImplementation(() => {}));
afterEach(() => {
  vi.useRealTimers();
  auth.offered = false;
  vi.restoreAllMocks();
});

describe('useFileDropController', () => {
  it('sends the files one at a time to the folder dropped on, with their progress', async () => {
    const { hook, pending, open } = setUp();
    act(() => {
      hook.result.current.drop([pdf('a.pdf'), pdf('b.odt')], { folderId: 'f1' }, 'folder');
    });
    expect(track).toHaveBeenCalledWith('Explorer', 'Imported', 'Folder');
    await waitFor(() => expect(pending).toHaveLength(1));
    expect(open.mock.calls[0]![0]).toMatchObject({
      name: 'a.pdf',
      kind: 'pdf',
      place: { folderId: 'f1' },
    });
    expect(open.mock.calls[0]![2]).toEqual({ ownerId: 'ada', where: 'livedoc' });
    expect(entries(hook)).toEqual(['a.pdf:uploading', 'b.odt:waiting']);
    act(() => pending[0]!.progress(0.5));
    expect(hook.result.current.queue.entries[0]!.share).toBe(0.5);
    await act(async () => pending[0]!.resolve({ ok: true, documentId: 'd1' }));
    await waitFor(() => expect(pending).toHaveLength(2));
    expect(open.mock.calls[1]![0]).toMatchObject({ name: 'b.odt', kind: 'text-document' });
  });

  it('refreshes once the batch settles, then names its arrivals and draws their previews', async () => {
    const preview = vi.fn(async () => {});
    const { hook, pending, refresh } = setUp();
    act(() => {
      hook.result.current.drop([pdf('a.pdf'), pdf('b.pdf')], {}, 'pane');
    });
    expect(track).toHaveBeenCalledWith('Explorer', 'Imported', 'Pane');
    await waitFor(() => expect(pending).toHaveLength(1));
    await act(async () => pending[0]!.resolve({ ok: true, documentId: 'd1', preview }));
    await waitFor(() => expect(pending).toHaveLength(2));
    expect(refresh).not.toHaveBeenCalled();
    await act(async () => pending[1]!.resolve({ ok: true, documentId: 'd2' }));
    await waitFor(() => expect(hook.result.current.arrivals).not.toBeNull());
    expect(refresh).toHaveBeenCalledWith('ada');
    expect(hook.result.current.arrivals).toMatchObject({
      placeKey: 'all',
      droppedOn: 'all',
      ids: ['d1', 'd2'],
    });
    await waitFor(() => expect(preview).toHaveBeenCalled());
    await waitFor(() =>
      expect(hook.result.current.queue.entries.map((e) => e.preview)).toEqual(['done', 'done']),
    );
  });

  it('keeps a failure with its reason, and retries it to the same place', async () => {
    const { hook, pending, open } = setUp();
    act(() => {
      hook.result.current.drop([pdf('a.pdf')], { folderId: 'f1' }, 'folder');
    });
    await waitFor(() => expect(pending).toHaveLength(1));
    await act(async () => pending[0]!.resolve({ ok: false, reason: 'Not stored.' }));
    await waitFor(() => expect(entries(hook)).toEqual(['a.pdf:failed']));
    expect(hook.result.current.queue.entries[0]!.reason).toBe('Not stored.');
    act(() => hook.result.current.retry(hook.result.current.queue.entries[0]!.file.id));
    await waitFor(() => expect(pending).toHaveLength(2));
    expect(open.mock.calls[1]![0]).toMatchObject({ place: { folderId: 'f1' } });
    await act(async () => pending[1]!.resolve({ ok: true, documentId: 'd1' }));
    await waitFor(() => expect(entries(hook)).toEqual(['a.pdf:added']));
  });

  it('retries every failure at once', async () => {
    const { hook, pending } = setUp();
    act(() => {
      hook.result.current.drop([pdf('a.pdf'), pdf('b.pdf')], {}, 'pane');
    });
    await waitFor(() => expect(pending).toHaveLength(1));
    await act(async () => pending[0]!.resolve({ ok: false, reason: 'x' }));
    await waitFor(() => expect(pending).toHaveLength(2));
    await act(async () => pending[1]!.resolve({ ok: false, reason: 'y' }));
    await waitFor(() => expect(entries(hook)).toEqual(['a.pdf:failed', 'b.pdf:failed']));
    act(() => hook.result.current.retryAll());
    await waitFor(() => expect(pending).toHaveLength(3));
  });

  it('closes the list, keeping no file, and sends nothing after', async () => {
    const { hook, pending, deps, refresh } = setUp();
    act(() => {
      hook.result.current.drop([pdf('a.pdf')], {}, 'pane');
    });
    await waitFor(() => expect(pending).toHaveLength(1));
    await act(async () => pending[0]!.resolve({ ok: true, documentId: 'd1' }));
    await waitFor(() => expect(hook.result.current.arrivals).not.toBeNull());
    act(() => hook.result.current.close());
    expect(hook.result.current.queue.entries).toEqual([]);
    hook.rerender({ ...deps, ownerId: 'someone-else' });
    expect(pending).toHaveLength(1);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it('keeps a guest where sign-in is offered in this browser for a drop on the root', async () => {
    auth.offered = true;
    const { hook, pending, open } = setUp({ signedIn: false });
    act(() => {
      hook.result.current.drop([pdf('a.pdf')], {}, 'pane');
    });
    await waitFor(() => expect(pending).toHaveLength(1));
    expect(open.mock.calls[0]![2]).toEqual({ ownerId: 'ada', where: 'browser' });
    // Kept in this browser, it is listed in This Browser: that is where it is selected.
    await act(async () => pending[0]!.resolve({ ok: true, documentId: 'd1' }));
    await waitFor(() =>
      expect(hook.result.current.arrivals).toMatchObject({ placeKey: 'offline', droppedOn: 'all' }),
    );
    // Said before the drop: a drop on the root adds to This Browser.
    expect(hook.result.current.rootLabel).toBe('This Browser');
  });

  it('names My Documents for a drop on the root kept in LiveDoc', () => {
    const { hook } = setUp();
    expect(hook.result.current.rootLabel).toBe('My Documents');
  });

  // A pane drawn again never selects, or follows, the same batch twice.
  it('lets each batch be selected once and followed once, for the page', () => {
    const { hook } = setUp();
    const claim = hook.result.current.claimArrivals;
    expect([claim(1, 'select'), claim(1, 'select'), claim(1, 'follow')]).toEqual([
      true,
      false,
      true,
    ]);
    expect([claim(1, 'follow'), claim(2, 'select')]).toEqual([false, true]);
  });

  it('makes nothing of an empty drop, and refuses one of too many files whole', () => {
    const { hook, open } = setUp();
    let refused: string | null = 'unset';
    act(() => {
      refused = hook.result.current.drop([], {}, 'pane');
    });
    expect(refused).toBeNull();
    const many = Array.from({ length: FILE_DROP_MAX_FILES + 1 }, (_, i) => pdf(`${i}.pdf`));
    act(() => {
      refused = hook.result.current.drop(many, {}, 'pane');
    });
    expect(refused).toBe(tooManyFiles(FILE_DROP_MAX_FILES + 1));
    expect(open).not.toHaveBeenCalled();
    expect(hook.result.current.queue.entries).toEqual([]);
  });

  it('holds files dropped before anyone is known, and sends them once someone is', async () => {
    const { hook, pending, deps } = setUp({ ownerId: null });
    act(() => {
      hook.result.current.drop([pdf('a.pdf')], {}, 'pane');
    });
    await waitFor(() => expect(entries(hook)).toEqual(['a.pdf:waiting']));
    hook.rerender({ ...deps, ownerId: 'ada' });
    await waitFor(() => expect(pending).toHaveLength(1));
  });

  it('says why files could not go when nobody becomes known in time', async () => {
    const { hook } = setUp({ ownerId: null, ownerWaitMs: 20 });
    act(() => {
      hook.result.current.drop([pdf('a.pdf')], {}, 'pane');
    });
    await waitFor(() => expect(entries(hook)).toEqual(['a.pdf:failed']));
    expect(hook.result.current.queue.entries[0]!.reason).toBe(FILE_DROP_NOT_READY);
    expect(FILE_DROP_OWNER_WAIT_MS).toBe(10_000);
  });

  it('starts no further file once nobody is here', async () => {
    const { hook, pending } = setUp();
    act(() => {
      hook.result.current.drop([pdf('a.pdf'), pdf('b.pdf')], {}, 'pane');
    });
    await waitFor(() => expect(pending).toHaveLength(1));
    hook.rerender({ ownerId: null, signedIn: true, refresh: vi.fn() });
    await act(async () => pending[0]!.resolve({ ok: true, documentId: 'd1' }));
    expect(pending).toHaveLength(1);
    expect(entries(hook)).toEqual(['a.pdf:added', 'b.pdf:waiting']);
  });

  it('leaves files already done alone when the wait for someone runs out', async () => {
    const { hook, pending, deps } = setUp();
    act(() => {
      hook.result.current.drop([pdf('a.pdf')], {}, 'pane');
    });
    await waitFor(() => expect(pending).toHaveLength(1));
    await act(async () => pending[0]!.resolve({ ok: false, reason: 'x' }));
    await waitFor(() => expect(entries(hook)).toEqual(['a.pdf:failed']));
    hook.rerender({ ...deps, ownerId: null, ownerWaitMs: 20 });
    act(() => {
      hook.result.current.drop([pdf('b.pdf')], {}, 'pane');
    });
    await waitFor(() =>
      expect(hook.result.current.queue.entries.map((e) => e.reason)).toEqual([
        'x',
        FILE_DROP_NOT_READY,
      ]),
    );
  });

  it('loads the openers with the first drop when none is handed in', async () => {
    opener.openDroppedFile.mockResolvedValue({ ok: true, documentId: 'd1' });
    const hook = renderHook(() =>
      useFileDropController({ ownerId: 'ada', signedIn: true, refresh: vi.fn(async () => {}) }),
    );
    act(() => {
      hook.result.current.drop([pdf('a.pdf')], {}, 'pane');
    });
    await waitFor(() => expect(entries({ result: hook.result } as never)).toEqual(['a.pdf:added']));
    expect(opener.openDroppedFile).toHaveBeenCalledTimes(1);
  });
});
