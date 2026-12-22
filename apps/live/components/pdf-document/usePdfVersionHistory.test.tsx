// @vitest-environment jsdom
// docs/specs/035-pdf-documents/version-history.md "The mode", "Restoring a version": See version history and Previous
// versions open the mode for a PDF stored in LiveDoc (dimmed in This Browser), list the versions with their reason
// lines, draw the current one and each chosen one read-only from its term's state, say what cannot be read, and let an
// Editor alone name and restore.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useEffect, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import type { AccessLevel, PdfVersionDto, PdfVersionListDto } from '@livedoc/api-schema';
import { base64OfBytes } from '@livedoc/office-packages';
import { PdfLiveChanges } from '@livedoc/pdf-documents';
import { ApiError } from '@/lib/api/core';
import { NAMED_VERSIONS_FULL, VERSION_FAILED } from '@/lib/office/office-version-list';
import {
  NAME_CURRENT_VERSION,
  PREVIOUS_VERSIONS,
  SEE_VERSION_HISTORY,
} from '@/lib/pdf-document/pdf-menus';
import type { PdfVersion } from '@/lib/pdf-document/pdf-version';
import type { PdfVersionChangesDrawing } from '@/lib/pdf-document/usePdfVersionChangeSteps';
import { NO_CHANGES_SHOWN } from '@/lib/office/office-version-changes';
import { PDF_VERSION_COPY } from '@/lib/pdf-document/pdf-version-list';
import { PDF_VERSIONS_LOCAL, usePdfVersionHistory } from './usePdfVersionHistory';
import { pdfVersionRefusal } from './usePdfVersionWrites';

const api = vi.hoisted(() => ({
  list: vi.fn(),
  read: vi.fn(),
  state: vi.fn(),
  blob: vi.fn(),
  nameCurrent: vi.fn(),
  name: vi.fn(),
  restore: vi.fn(),
}));
vi.mock('@/lib/api/pdf-versions', () => ({
  apiListPdfVersions: api.list,
  apiReadPdfVersion: api.read,
  apiNameCurrentPdfVersion: api.nameCurrent,
  apiNamePdfVersion: api.name,
  apiRestorePdfVersion: api.restore,
}));
vi.mock('@/lib/api/pdf-documents', () => ({ apiLoadPdfState: api.state }));
vi.mock('@/lib/api/files', () => ({ apiReadBlob: api.blob }));
const tracked = vi.hoisted(() => [] as string[][]);
vi.mock('@/lib/telemetry', () => ({ track: (...args: string[]) => tracked.push(args) }));

afterEach(cleanup);

const where = { ownerId: 'me', documentId: 'D', tabId: 't1', shareCode: null };
const FIRST = 'a'.repeat(64);
const SECOND = 'b'.repeat(64);

/** A term's live changes written in two steps, with the snapshot after the first. */
function written() {
  const doc = PdfLiveChanges.load();
  doc.getMap('fieldValues').set('f1', 'early');
  const early = Y.encodeSnapshot(Y.snapshot(doc));
  doc.getMap('fieldValues').set('f1', 'later');
  return { state: PdfLiveChanges.encode(doc), early, client: doc.clientID };
}

const version = (over: Partial<PdfVersionDto>): PdfVersionDto => ({
  ...{ id: 'v1', kind: 'named', name: 'Draft', takenAt: Date.now(), takenBy: null },
  ...{ restoredFrom: null, editors: [], term: 2, blob: SECOND, reason: null, pinned: false },
  ...over,
});

/** What each version drawn holds: its field's value, read from the state the surface would load; and the changes it
 *  is drawn with, whose keys' step it takes, as a surface does. */
function Drawn({
  shown,
  id,
  changes = null,
}: {
  shown: PdfVersion;
  id: string;
  changes?: PdfVersionChangesDrawing | null;
}) {
  // Said once the step is handed over, after version history took it: the keys reach it from then.
  const [handed, setHanded] = useState<PdfVersionChangesDrawing | null>(null);
  useEffect(() => {
    if (!changes) return;
    changes.onStep(async (forward) => (forward ? 'Change 1 of 1, page 1' : null));
    queueMicrotask(() => setHanded(changes));
    return () => changes.onStep(null);
  }, [changes]);
  const [value, setValue] = useState<string | null>(null);
  useEffect(() => {
    void shown.deps.loadState(where).then((read) => {
      const doc = PdfLiveChanges.load([read.update]);
      setValue(
        `${id}:${read.storedFile.slice(0, 1)}:${String(doc.getMap('fieldValues').get('f1'))}`,
      );
    });
  }, [shown, id]);
  return (
    <>
      <p data-testid="drawn">{value}</p>
      <p data-testid="changes" data-stepping={handed === changes && changes ? '' : undefined}>
        {changes
          ? [...changes.shown.fields].map(([field, colour]) => `${field}:${colour}`).join()
          : 'none'}
      </p>
    </>
  );
}

function Harness({
  local = false,
  level = 'edit',
  onClosed = () => {},
  onCompare = null,
}: {
  local?: boolean;
  level?: AccessLevel;
  onClosed?: () => void;
  onCompare?: ((name: string, version: PdfVersion) => void) | null;
}) {
  const history = usePdfVersionHistory({
    scope: where,
    local,
    level,
    renderVersion: (shown, key, changes) => (
      <Drawn key={key} shown={shown} id={key} changes={changes} />
    ),
    onClosed,
    onCompare,
  });
  const [details, setDetails] = useState(false);
  const button = (id: string, label: string) => {
    const action = history.actions[id]!;
    return (
      <button type="button" disabled={action.disabled} onClick={() => action.run()}>
        {label}
      </button>
    );
  };
  return (
    <>
      {button(SEE_VERSION_HISTORY, 'See version history')}
      {button(PREVIOUS_VERSIONS, 'Previous versions')}
      {button(NAME_CURRENT_VERSION, 'Name current version')}
      <button type="button" onClick={() => history.openVersion('v1')}>
        View signed version
      </button>
      {history.actions[SEE_VERSION_HISTORY]!.hint ? (
        <p>{history.actions[SEE_VERSION_HISTORY]!.hint}</p>
      ) : null}
      {history.saveDetails ? (
        <button type="button" onClick={() => setDetails(true)}>
          Saved
        </button>
      ) : null}
      {details ? history.saveDetails?.(() => setDetails(false)) : null}
      {history.mode}
    </>
  );
}

const drawn = () => screen.getByTestId('drawn').textContent;
const changesDrawn = () => screen.getByTestId('changes').textContent;

describe('usePdfVersionHistory', () => {
  let term: ReturnType<typeof written>;
  let earlier: ReturnType<typeof written>;
  let list: PdfVersionListDto;
  beforeEach(() => {
    tracked.splice(0);
    term = written();
    earlier = written();
    list = {
      term: 2,
      lastEdit: null,
      versions: [
        version({ id: 'v2', reason: 'flattened', name: null, kind: 'automatic' }),
        version({ id: 'v1', term: 1, blob: FIRST, takenAt: Date.now() - 1000 }),
      ],
    };
    api.list.mockReset().mockResolvedValue(list);
    api.state.mockReset().mockResolvedValue({
      update: term.state,
      stateVector: Uint8Array.of(0),
      storedFile: SECOND,
    });
    api.read.mockReset().mockImplementation(async (_scope, id: string) => {
      const listed = list.versions.find((v) => v.id === id)!;
      return {
        version: listed,
        snapshot: base64OfBytes(listed.term === 1 ? earlier.early : term.early),
        previous: base64OfBytes(Y.encodeSnapshot(Y.emptySnapshot)),
        clients: {},
        deletedBy: {},
        changes: listed.term === 1 ? base64OfBytes(earlier.state) : null,
      };
    });
  });

  it('is dimmed in This Browser, saying why', () => {
    render(<Harness local />);
    for (const name of ['See version history', 'Previous versions', 'Name current version'])
      expect(screen.getByRole('button', { name }).hasAttribute('disabled')).toBe(true);
    expect(screen.getByText(PDF_VERSIONS_LOCAL.hint)).toBeTruthy();
  });

  it('opens on the current version, then draws each chosen one from its term, with its reason', async () => {
    const onClosed = vi.fn();
    render(<Harness onClosed={onClosed} />);
    fireEvent.click(screen.getByRole('button', { name: 'See version history' }));
    expect(tracked).toEqual([['Pdf', 'Opened', 'VersionHistory']]);
    await waitFor(() => expect(drawn()).toBe('current:b:later'));
    expect(screen.getByText('Flattened')).toBeTruthy();
    const listbox = screen.getByRole('listbox');
    fireEvent.keyDown(listbox, { key: 'ArrowDown' });
    await waitFor(() => expect(drawn()).toBe('v2:b:early'));
    fireEvent.keyDown(listbox, { key: 'ArrowDown' });
    await waitFor(() => expect(drawn()).toBe('v1:a:early'));
    fireEvent.keyDown(listbox, { key: 'Home' });
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(onClosed).toHaveBeenCalled();
  });

  it('opens Previous versions on the newest version of an earlier term, or says none is kept', async () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Previous versions' }));
    await waitFor(() => expect(drawn()).toBe('v1:a:early'));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    api.list.mockResolvedValueOnce({ ...list, versions: [list.versions[0]!] });
    fireEvent.click(screen.getByRole('button', { name: 'Previous versions' }));
    expect((await screen.findByRole('status')).textContent).toBe(PDF_VERSION_COPY.noEarlierFile);
  });

  it('says when the history or a version cannot be read', async () => {
    api.list.mockRejectedValueOnce(new Error('503'));
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'See version history' }));
    await screen.findByRole('alert');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(drawn()).toBe('current:b:later'));
    api.read.mockRejectedValueOnce(new Error('404'));
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'ArrowDown' });
    expect((await screen.findByRole('status')).textContent).toBe(PDF_VERSION_COPY.unreadable);
    // A version of an earlier term whose kept changes did not come is unreadable too.
    api.read.mockResolvedValueOnce({ version: list.versions[1], snapshot: '', changes: null });
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'End' });
    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toBe(PDF_VERSION_COPY.unreadable),
    );
  });

  it('drops an answer that came after the mode was left', async () => {
    let answer: (listed: PdfVersionListDto) => void = () => {};
    api.list.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'See version history' }));
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await act(async () => answer(list));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  // version-history.md "Share roles": a Participant sees the versions; naming and restoring are an Editor's.
  it('offers a Participant no menu on a version, and Name current version dimmed', async () => {
    render(<Harness level="participate" />);
    expect(
      screen.getByRole('button', { name: 'Name current version' }).hasAttribute('disabled'),
    ).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'See version history' }));
    await waitFor(() => expect(drawn()).toBe('current:b:later'));
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'ArrowDown' });
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'ContextMenu' });
    expect(screen.queryByRole('menuitem')).toBeNull();
  });

  // version-history.md "Comparing with now": it reads only, so whoever sees the mode may.
  it('hands a version, under its name and as it stood, to be compared with now, by a Participant too', async () => {
    const onCompare = vi.fn();
    render(<Harness level="participate" onCompare={onCompare} />);
    fireEvent.click(screen.getByRole('button', { name: 'See version history' }));
    await waitFor(() => expect(drawn()).toBe('current:b:later'));
    const listbox = screen.getByRole('listbox');
    fireEvent.keyDown(listbox, { key: 'ContextMenu' });
    expect(screen.queryByRole('menuitem')).toBeNull();
    fireEvent.keyDown(listbox, { key: 'End' });
    fireEvent.keyDown(listbox, { key: 'ContextMenu' });
    expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
      'Compare with now',
    ]);
    fireEvent.click(screen.getByRole('menuitem'));
    await waitFor(() => expect(onCompare).toHaveBeenCalledOnce());
    const [name, compared] = onCompare.mock.calls[0] as [string, PdfVersion];
    expect(name).toBe('Draft');
    const read = await compared.deps.loadState(where);
    expect(read.storedFile).toBe(FIRST);
    expect(PdfLiveChanges.load([read.update]).getMap('fieldValues').get('f1')).toBe('early');

    api.read.mockRejectedValue(new Error('gone'));
    fireEvent.keyDown(listbox, { key: 'ContextMenu' });
    fireEvent.click(screen.getByRole('menuitem'));
    await waitFor(() => expect(screen.getByText(PDF_VERSION_COPY.unreadable)).toBeTruthy());
    expect(onCompare).toHaveBeenCalledOnce();
  });

  it('names in place, names the current version, and restores in the term and an earlier one', async () => {
    api.name.mockReset().mockResolvedValue({});
    api.nameCurrent.mockReset().mockResolvedValue({});
    api.restore.mockReset().mockResolvedValue({});
    const onClosed = vi.fn();
    render(<Harness onClosed={onClosed} />);
    fireEvent.click(screen.getByRole('button', { name: 'Name current version' }));
    fireEvent.change(await screen.findByRole('textbox', { name: 'Version name' }), {
      target: { value: 'Signed off' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(api.nameCurrent).toHaveBeenCalledWith(where, 'Signed off', undefined),
    );
    expect(tracked).toContainEqual(['Pdf', 'Changed', 'VersionNamed']);

    fireEvent.click(screen.getByRole('button', { name: 'See version history' }));
    await waitFor(() => expect(drawn()).toBe('current:b:later'));
    const listbox = screen.getByRole('listbox');
    fireEvent.keyDown(listbox, { key: 'ArrowDown' });
    fireEvent.keyDown(listbox, { key: 'ContextMenu' });
    fireEvent.click(screen.getByRole('menuitem', { name: 'Name this version' }));
    const field = screen.getByRole('textbox', { name: 'Version name' });
    fireEvent.change(field, { target: { value: 'Flat' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    await waitFor(() => expect(api.name).toHaveBeenCalledWith(where, 'v2', 'Flat', undefined));

    fireEvent.keyDown(listbox, { key: 'ContextMenu' });
    fireEvent.click(screen.getByRole('menuitem', { name: 'Restore this version' }));
    fireEvent.click(screen.getByRole('button', { name: 'Restore' }));
    await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());
    expect(tracked).toContainEqual(['Pdf', 'Changed', 'VersionRestored.Same']);
    expect(onClosed).toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'See version history' }));
    await waitFor(() => expect(drawn()).toBe('current:b:later'));
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'End' });
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'ContextMenu' });
    fireEvent.click(screen.getByRole('menuitem', { name: 'Restore this version' }));
    fireEvent.click(screen.getByRole('button', { name: 'Restore' }));
    await waitFor(() => expect(api.restore).toHaveBeenCalledWith(where, 'v1', undefined));
    expect(tracked).toContainEqual(['Pdf', 'Changed', 'VersionRestored.Earlier']);
  });

  // version-history.md "Show changes": on by default, each change in its writer's colour; none for a version that
  // opened a stored file; the keys go between them, saying where.
  it("draws what a version changed, in its writer's colour, and goes between the changes", async () => {
    const ada = term.client;
    api.read.mockImplementation(async (_scope, id: string) => ({
      version: list.versions.find((v) => v.id === id) ?? version({ id }),
      snapshot: base64OfBytes(term.early),
      previous: base64OfBytes(Y.encodeSnapshot(Y.emptySnapshot)),
      clients: { [String(ada)]: { key: 'k-ada', name: 'Ada', color: '#aa0000' } },
      deletedBy: {},
      changes: null,
    }));
    list.versions.unshift(version({ id: 'v3', kind: 'automatic', name: null }));
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'See version history' }));
    await waitFor(() => expect(drawn()).toBe('current:b:later'));
    expect(screen.queryByRole('checkbox', { name: 'Show changes' })).toBeNull();
    const listbox = screen.getByRole('listbox');
    const chord = { ctrlKey: true, altKey: true };
    fireEvent.keyDown(listbox, { code: 'KeyK', key: 'k', ...chord });
    fireEvent.keyUp(listbox, { code: 'ControlLeft', key: 'Control' });
    expect(screen.getByRole('status').textContent).toBe(NO_CHANGES_SHOWN);

    fireEvent.keyDown(listbox, { key: 'ArrowDown' });
    await waitFor(() => expect(changesDrawn()).toBe(`f1:#aa0000`));
    await waitFor(() =>
      expect(screen.getByTestId('changes').hasAttribute('data-stepping')).toBe(true),
    );
    fireEvent.keyDown(listbox, { code: 'KeyK', key: 'k', ...chord });
    fireEvent.keyUp(listbox, { code: 'ControlLeft', key: 'Control' });
    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toBe('Change 1 of 1, page 1'),
    );
    fireEvent.keyDown(listbox, { code: 'KeyJ', key: 'j', ...chord });
    fireEvent.keyUp(listbox, { code: 'ControlLeft', key: 'Control' });
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe(NO_CHANGES_SHOWN));

    fireEvent.click(screen.getByRole('checkbox', { name: 'Show changes' }));
    expect(changesDrawn()).toBe('none');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Show changes' }));
    expect(changesDrawn()).toBe('f1:#aa0000');

    // v2 opened a stored file: it compares with nothing, and says so.
    fireEvent.keyDown(listbox, { key: 'ArrowDown' });
    await waitFor(() => expect(drawn()).toBe('v2:b:early'));
    expect(changesDrawn()).toBe('none');
    expect(screen.getByText(NO_CHANGES_SHOWN)).toBeTruthy();
  });

  it('says who deleted what, which is not drawn', async () => {
    const doc = PdfLiveChanges.load();
    doc.getMap('pages').set('p:2', new Y.Map<unknown>([['deleted', true]]));
    const state = PdfLiveChanges.encode(doc);
    api.state.mockResolvedValue({
      update: state,
      stateVector: Uint8Array.of(0),
      storedFile: SECOND,
    });
    api.read.mockImplementation(async (_scope, id: string) => ({
      version: version({ id, kind: 'automatic', name: null }),
      snapshot: base64OfBytes(Y.encodeSnapshot(Y.snapshot(doc))),
      previous: base64OfBytes(Y.encodeSnapshot(Y.emptySnapshot)),
      clients: { [String(doc.clientID)]: { key: 'k-ben', name: 'Ben', color: '#0000bb' } },
      deletedBy: {},
      changes: null,
    }));
    list.versions.unshift(version({ id: 'v3', kind: 'automatic', name: null }));
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'See version history' }));
    await waitFor(() => expect(drawn()).not.toBeNull());
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'ArrowDown' });
    expect(await screen.findByText('Ben deleted 1 page')).toBeTruthy();
  });

  it("opens from the save status's last edit, and reads it there", async () => {
    api.list.mockResolvedValue({
      ...list,
      lastEdit: { at: Date.now() - 120_000, editor: { key: 'k', name: 'Ada', color: null } },
    });
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Saved' }));
    fireEvent.click(
      await screen.findByRole('button', { name: 'Last edit was 2 minutes ago by Ada' }),
    );
    await waitFor(() => expect(drawn()).toBe('current:b:later'));
    expect(screen.queryByRole('button', { name: /Last edit/ })).toBeNull();
  });

  // signing.md "Changes after a signature": View signed version opens the mode on the version it names.
  it('opens on a version asked for by its id', async () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'View signed version' }));
    await waitFor(() => expect(drawn()).toBe('v1:a:early'));
    expect(screen.getByRole('option', { selected: true }).textContent).toContain('Draft');
  });

  it('offers no last edit in This Browser', () => {
    render(<Harness local />);
    expect(screen.queryByRole('button', { name: 'Saved' })).toBeNull();
  });

  it('says each refusal in its own words, keeping the mode open', async () => {
    expect(pdfVersionRefusal(new ApiError('x', 409, 'named_versions_full'))).toBe(
      NAMED_VERSIONS_FULL,
    );
    expect(pdfVersionRefusal(new ApiError('x', 409, 'blob_missing'))).toBe(
      PDF_VERSION_COPY.fileGone,
    );
    expect(pdfVersionRefusal(new ApiError('x', 404, 'version_not_found'))).toBe(
      PDF_VERSION_COPY.versionGone,
    );
    expect(pdfVersionRefusal(new Error('x'))).toBe(VERSION_FAILED);
    api.restore.mockReset().mockRejectedValue(new ApiError('x', 409, 'blob_missing'));
    api.name.mockReset().mockRejectedValue(new Error('503'));
    api.nameCurrent.mockReset().mockRejectedValue(new ApiError('x', 409, 'named_versions_full'));
    render(<Harness />);
    fireEvent.click(screen.getByRole('button', { name: 'Name current version' }));
    fireEvent.change(await screen.findByRole('textbox', { name: 'Version name' }), {
      target: { value: 'One more' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect((await screen.findByRole('alert')).textContent).toBe(NAMED_VERSIONS_FULL);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    fireEvent.click(screen.getByRole('button', { name: 'See version history' }));
    await waitFor(() => expect(drawn()).toBe('current:b:later'));
    const listbox = screen.getByRole('listbox');
    fireEvent.keyDown(listbox, { key: 'End' });
    fireEvent.keyDown(listbox, { key: 'ContextMenu' });
    fireEvent.click(screen.getByRole('menuitem', { name: 'Rename' }));
    const field = screen.getByRole('textbox', { name: 'Version name' });
    fireEvent.change(field, { target: { value: 'Again' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe(VERSION_FAILED));
    fireEvent.keyDown(listbox, { key: 'ContextMenu' });
    fireEvent.click(screen.getByRole('menuitem', { name: 'Restore this version' }));
    fireEvent.click(screen.getByRole('button', { name: 'Restore' }));
    await waitFor(() =>
      expect(screen.getByRole('status').textContent).toBe(PDF_VERSION_COPY.fileGone),
    );
    expect(screen.getByRole('listbox')).toBeTruthy();
  });
});
