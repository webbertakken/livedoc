// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/api/trash', () => ({ apiRestoreDocument: vi.fn() }));
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

const { apiRestoreDocument } = await import('@/lib/api/trash');
const { track } = await import('@/lib/telemetry');
const { handOffDeleteUndo, offerDeleteUndo, offerDeletesUndo, takeDeleteUndo } =
  await import('./document-delete-undo');

// docs/specs/013-workspace/trash.md "Deleting": the Undo on "“Roadmap” deleted", and its hand-over from the editor.
afterEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
});

const toast = () => ({ action: vi.fn(), dismissAction: vi.fn(), success: vi.fn(), error: vi.fn() });

describe('offerDeleteUndo', () => {
  it('restores on Undo, closes the toast, counts it by its Trash and says so', async () => {
    vi.mocked(apiRestoreDocument).mockResolvedValueOnce(null);
    const t = toast();
    const onRestored = vi.fn();
    offerDeleteUndo(t as never, { ownerId: 'me', id: 'd1', trash: 'Team', onRestored });
    const spec = t.action.mock.calls[0]![0] as {
      key: string;
      message: string;
      actions: { onSelect: () => void; ariaLabel: string }[];
    };
    expect(spec.message).toBe('Document deleted');
    expect(spec.actions[0]!.ariaLabel).toBe('Undo: restore the document');
    spec.actions[0]!.onSelect();
    expect(t.dismissAction).toHaveBeenCalledWith(spec.key);
    await vi.waitFor(() => expect(t.success).toHaveBeenCalledWith('Document restored'));
    expect(onRestored).toHaveBeenCalled();
    expect(track).toHaveBeenCalledWith('Trash', 'Restored', 'Team');
  });

  it('says where it still is when the restore fails', async () => {
    vi.mocked(apiRestoreDocument).mockRejectedValueOnce(new Error('503'));
    const t = toast();
    offerDeleteUndo(t as never, { ownerId: 'me', id: 'd1', trash: 'Personal' });
    (t.action.mock.calls[0]![0] as { actions: { onSelect: () => void }[] }).actions[0]!.onSelect();
    await vi.waitFor(() => expect(t.error).toHaveBeenCalled());
    expect(t.success).not.toHaveBeenCalled();
  });

  it('names the document it deleted, restored or could not restore', async () => {
    vi.mocked(apiRestoreDocument)
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(new Error('503'));
    const t = toast();
    offerDeleteUndo(t as never, { ownerId: 'me', id: 'd1', name: 'Roadmap', trash: 'Personal' });
    const spec = t.action.mock.calls[0]![0] as {
      message: string;
      actions: { onSelect: () => void; ariaLabel: string }[];
    };
    expect(spec.message).toBe('“Roadmap” deleted');
    expect(spec.actions[0]!.ariaLabel).toBe('Undo: restore “Roadmap”');
    spec.actions[0]!.onSelect();
    await vi.waitFor(() => expect(t.success).toHaveBeenCalledWith('“Roadmap” restored'));
    spec.actions[0]!.onSelect();
    await vi.waitFor(() =>
      expect(t.error).toHaveBeenCalledWith(
        'Could not restore “Roadmap”. It is in the Trash, in Settings.',
      ),
    );
  });
});

describe('the hand-over from the editor', () => {
  it('is taken once', () => {
    handOffDeleteUndo('d1', 'Personal', 'Roadmap', 1_000);
    expect(takeDeleteUndo(2_000)).toEqual({ id: 'd1', name: 'Roadmap', trash: 'Personal' });
    expect(takeDeleteUndo(2_000)).toBeNull();
  });

  it('carries no name for an unnamed document', () => {
    handOffDeleteUndo('d1', 'Local', '', 1_000);
    expect(takeDeleteUndo(2_000)).toEqual({ id: 'd1', name: null, trash: 'Local' });
  });

  it('is dropped when stale or malformed', () => {
    handOffDeleteUndo('d1', 'Personal', 'Roadmap', 1_000);
    expect(takeDeleteUndo(60_000)).toBeNull();
    sessionStorage.setItem('livedoc:deleted-document', '{"id":1}');
    expect(takeDeleteUndo()).toBeNull();
    sessionStorage.setItem('livedoc:deleted-document', 'not json');
    expect(takeDeleteUndo()).toBeNull();
  });
});

// docs/specs/013-workspace/explorer-selection.md "Acting on the selection": one toast for a selection sent to the Trash.
describe('offerDeletesUndo', () => {
  type Spec = {
    key: string;
    message: string;
    actions: { onSelect: () => void; ariaLabel: string }[];
  };
  const items = [
    { id: 'd1', trash: 'Personal' as const },
    { id: 'd2', trash: 'Team' as const },
  ];

  it('says how many went, and restores them all on Undo, counting each by its Trash', async () => {
    vi.mocked(apiRestoreDocument).mockResolvedValue(null);
    const t = toast();
    const onRestored = vi.fn();
    offerDeletesUndo(t as never, { ownerId: 'me', items, onRestored });
    const spec = t.action.mock.calls[0]![0] as Spec;
    expect(spec.message).toBe('2 documents moved to Trash');
    expect(spec.actions[0]!.ariaLabel).toBe('Undo: restore 2 documents');
    spec.actions[0]!.onSelect();
    expect(t.dismissAction).toHaveBeenCalledWith(spec.key);
    await vi.waitFor(() => expect(t.success).toHaveBeenCalledWith('2 documents restored'));
    expect(onRestored).toHaveBeenCalledWith(['d1', 'd2']);
    expect(vi.mocked(track).mock.calls).toEqual([
      ['Trash', 'Restored', 'Personal'],
      ['Trash', 'Restored', 'Team'],
    ]);
  });

  it('restores what it can and says how many stayed in the Trash', async () => {
    vi.mocked(apiRestoreDocument)
      .mockResolvedValueOnce(null)
      .mockRejectedValueOnce(new Error('503'));
    const t = toast();
    const onRestored = vi.fn();
    offerDeletesUndo(t as never, { ownerId: 'me', items, onRestored });
    (t.action.mock.calls[0]![0] as Spec).actions[0]!.onSelect();
    await vi.waitFor(() =>
      expect(t.error).toHaveBeenCalledWith("1 document couldn't be restored. It is in the Trash."),
    );
    expect(onRestored).toHaveBeenCalledWith(['d1']);
    expect(t.success).toHaveBeenCalledWith('1 document restored');
  });

  it('says nothing restored when none came back', async () => {
    vi.mocked(apiRestoreDocument).mockRejectedValue(new Error('503'));
    const t = toast();
    offerDeletesUndo(t as never, { ownerId: 'me', items });
    (t.action.mock.calls[0]![0] as Spec).actions[0]!.onSelect();
    await vi.waitFor(() =>
      expect(t.error).toHaveBeenCalledWith(
        "2 documents couldn't be restored. They are in the Trash.",
      ),
    );
    expect(t.success).not.toHaveBeenCalled();
  });
});
