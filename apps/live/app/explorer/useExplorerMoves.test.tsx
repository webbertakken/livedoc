// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ToastActionSpec } from '@/hooks/ui/useToast';
import type { DocumentListItem, Folder, TeamListItem } from '@/lib/api-client';
import type { MoveBatch } from '@/lib/document-move-batch';
import type { TeamDocumentRow } from '@/hooks/persistence/useTeamLibrariesSweep';

vi.mock('@/lib/api-client', () => ({
  apiCreateFolder: vi.fn(),
  apiSetDocumentFolder: vi.fn(),
  apiUpdateFolder: vi.fn(),
}));
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

const { apiCreateFolder, apiSetDocumentFolder, apiUpdateFolder } = await import('@/lib/api-client');
const { track } = await import('@/lib/telemetry');
const { useExplorerMoves } = await import('./useExplorerMoves');

// A move that fails says so (docs/specs/013-workspace/folders.md "A move that fails says so"): every
// move ends in its toast or lands, and a failure logs `[explorer-move] <kind> failed`.

const doc = (id: string) => ({ id, name: id, folderId: null }) as DocumentListItem;
const teamDoc = (id: string, teamId: string) =>
  ({ id, folderId: null, team: { id: teamId } }) as TeamDocumentRow;
const namedTeamDoc = (id: string, teamId: string) =>
  ({
    id,
    name: `Doc ${id}`,
    folderId: null,
    team: { id: teamId, name: 'Design' },
  }) as TeamDocumentRow;

function setup() {
  let list = [doc('a'), doc('b')];
  const setDocuments = vi.fn(
    (next: DocumentListItem[] | ((p: DocumentListItem[]) => DocumentListItem[])) => {
      list = typeof next === 'function' ? next(list) : next;
    },
  );
  const toast = {
    error: vi.fn(),
    success: vi.fn(),
    action: vi.fn<(spec: ToastActionSpec) => void>(),
    dismissAction: vi.fn(),
  };
  const refreshFolders = vi.fn(() => Promise.resolve());
  const refreshTeamLibraries = vi.fn();
  const refreshPersonal = vi.fn(() => Promise.resolve());
  const moveDocumentToFolder =
    vi.fn<(id: string, folderId: string | null, batch?: MoveBatch) => void>();
  const { result } = renderHook(() =>
    useExplorerMoves({
      ownerId: 'owner-1',
      documents: list,
      setDocuments,
      folders: [{ id: 'pf1', name: 'Plans', parentId: null }] as Folder[],
      teams: [{ id: 'team-2', name: 'Research' }] as TeamListItem[],
      teamFolders: [
        {
          id: 'tf1',
          name: 'Specs',
          parentId: null,
          path: 'Specs',
          teamId: 'team-1',
          teamName: 'Design',
        },
      ],
      teamDocuments: [teamDoc('t1', 'team-1'), namedTeamDoc('t2', 'team-1')],
      descendantSet: () => new Set<string>(),
      refreshFolders,
      refreshTeamLibraries,
      refreshPersonal,
      moveDocumentToFolder,
      toast,
    }),
  );
  return {
    moves: result.current,
    toast,
    refreshFolders,
    refreshTeamLibraries,
    refreshPersonal,
    moveDocumentToFolder,
    ids: () => list.map((d) => d.id),
  };
}

const warned = () => vi.mocked(console.warn).mock.calls.map(([message]) => String(message));

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('moving a folder', () => {
  it('refreshes the folders once the move landed, and counts it', async () => {
    vi.mocked(apiUpdateFolder).mockResolvedValueOnce({} as Folder);
    const { moves, toast, refreshFolders } = setup();
    moves.moveFolderToParent('f1', 'f2');
    await vi.waitFor(() => expect(refreshFolders).toHaveBeenCalled());
    expect(track).toHaveBeenCalledWith('Folder', 'Moved');
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('says so, and logs it, when the move fails', async () => {
    vi.mocked(apiUpdateFolder).mockRejectedValueOnce(new Error('offline'));
    const { moves, toast, refreshFolders } = setup();
    moves.moveFolderToParent('f1', 'f2');
    await vi.waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith('Could not move the folder. Try again.'),
    );
    expect(refreshFolders).not.toHaveBeenCalled();
    expect(track).not.toHaveBeenCalled();
    expect(warned()).toEqual(['[explorer-move] folder failed folder=f1: offline']);
  });
});

describe('moving a document into a team', () => {
  it('brings the row back, says so and logs it when the move fails', async () => {
    vi.mocked(apiSetDocumentFolder).mockRejectedValueOnce(new Error('offline'));
    const { moves, toast, ids } = setup();
    moves.moveDocumentToTeam('b', 'team-1');
    expect(ids()).toEqual(['a']);
    await vi.waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith('Couldn’t move “b” to the team. Try again.'),
    );
    expect(ids()).toEqual(['b', 'a']);
    expect(warned()).toEqual(['[explorer-move] document-to-team failed document=b: offline']);
  });
});

describe('moving a team document within its team', () => {
  it('re-sweeps the teams once the move landed', async () => {
    vi.mocked(apiSetDocumentFolder).mockResolvedValueOnce(undefined);
    const { moves, toast, refreshTeamLibraries } = setup();
    moves.moveDocumentTo('t1', { teamId: 'team-1', folderId: 'tf1' });
    await vi.waitFor(() => expect(refreshTeamLibraries).toHaveBeenCalled());
    expect(track).toHaveBeenCalledWith('Team', 'Moved', 'Document');
    expect(toast.error).not.toHaveBeenCalled();
  });

  // docs/specs/004-interface-design/toasts.md "Naming what it acted on".
  it('says where it went with an Undo that moves it back', async () => {
    vi.mocked(apiSetDocumentFolder).mockResolvedValue(undefined);
    const { moves, toast } = setup();
    moves.moveDocumentTo('t2', { teamId: 'team-1', folderId: 'tf1' });
    await vi.waitFor(() => expect(toast.action).toHaveBeenCalledOnce());
    const offer = toast.action.mock.calls[0]![0];
    expect(offer.message).toBe('“Doc t2” moved to “Specs”');
    offer.actions[0]!.onSelect();
    expect(vi.mocked(apiSetDocumentFolder)).toHaveBeenLastCalledWith(
      'owner-1',
      't2',
      null,
      'team-1',
    );
    await vi.waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith('“Doc t2” moved back to “Design”'),
    );
    expect(toast.action).toHaveBeenCalledOnce();
    expect(track).toHaveBeenCalledWith('Team', 'Moved', 'Undo');
  });

  it('says so, and logs it, when the move fails', async () => {
    vi.mocked(apiSetDocumentFolder).mockRejectedValueOnce(new Error('offline'));
    const { moves, toast, refreshTeamLibraries } = setup();
    moves.moveDocumentTo('t1', { teamId: 'team-1', folderId: 'tf1' });
    await vi.waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith('Could not move the document. Try again.'),
    );
    expect(refreshTeamLibraries).not.toHaveBeenCalled();
    expect(track).not.toHaveBeenCalled();
    expect(warned()).toEqual(['[explorer-move] team-document failed document=t1: offline']);
  });
});

describe('moving a team document out of its team', () => {
  it('re-sweeps the teams and My Documents once the move landed', async () => {
    vi.mocked(apiSetDocumentFolder).mockResolvedValueOnce(undefined);
    const { moves, refreshTeamLibraries, refreshPersonal } = setup();
    moves.moveDocumentTo('t1', { teamId: null, folderId: null });
    await vi.waitFor(() => expect(refreshPersonal).toHaveBeenCalledWith('owner-1'));
    expect(refreshTeamLibraries).toHaveBeenCalled();
    expect(track).toHaveBeenCalledWith('Team', 'Removed', 'Document');
  });

  it.each([
    ['to My Documents', null],
    ['to another team', 'team-2'],
  ])('says so, and logs it, when the move %s fails', async (_, teamId) => {
    vi.mocked(apiSetDocumentFolder).mockRejectedValueOnce(new Error('offline'));
    const { moves, toast, refreshPersonal } = setup();
    moves.moveDocumentTo('t1', { teamId, folderId: null });
    await vi.waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        'Couldn’t move the document out of the team. Try again.',
      ),
    );
    expect(refreshPersonal).not.toHaveBeenCalled();
    expect(track).not.toHaveBeenCalled();
    expect(warned()).toEqual(['[explorer-move] team-document-out failed document=t1: offline']);
  });
});

describe('making a folder from the picker', () => {
  it('hands the folder back once made', async () => {
    vi.mocked(apiCreateFolder).mockResolvedValueOnce({
      id: 'n1',
      name: 'New',
      parentId: null,
    } as Folder);
    const { moves, toast } = setup();
    await expect(moves.createMoveFolder('New', null, null)).resolves.toEqual({
      id: 'n1',
      name: 'New',
      parentId: null,
    });
    expect(toast.error).not.toHaveBeenCalled();
  });

  it('answers none, says so and logs it when the folder cannot be made', async () => {
    vi.mocked(apiCreateFolder).mockRejectedValueOnce(new Error('offline'));
    const { moves, toast } = setup();
    await expect(moves.createMoveFolder('New', null, null)).resolves.toBeNull();
    expect(toast.error).toHaveBeenCalledWith('Could not create “New”. Try again.');
    expect(warned()).toEqual(['[explorer-move] new-folder failed: offline']);
  });
});

// docs/specs/013-workspace/explorer-selection.md "Acting on the selection": a selection moves as one, each document by
// its own route, said once for them all.
describe('moving a selection', () => {
  it('hands each personal document to the folder move with one batch, said once', async () => {
    const { moves, toast, moveDocumentToFolder } = setup();
    await moves.moveDocumentsTo(['a', 'b'], { teamId: null, folderId: null });
    const batches = moveDocumentToFolder.mock.calls.map((c) => c[2]);
    expect(moveDocumentToFolder.mock.calls.map((c) => c.slice(0, 2))).toEqual([
      ['a', null],
      ['b', null],
    ]);
    expect(batches[0]).toBe(batches[1]);
    batches[0]!.landed('a', 'my-documents', vi.fn());
    batches[0]!.landed('b', 'my-documents', vi.fn());
    expect(toast.action).toHaveBeenCalledOnce();
    expect(toast.action.mock.calls[0]![0].message).toBe('2 documents moved to My Documents');
  });

  it('moves team documents within their team once, with one Undo that moves them all back', async () => {
    vi.mocked(apiSetDocumentFolder).mockResolvedValue(undefined);
    const { moves, toast } = setup();
    void moves.moveDocumentsTo(['t1', 't2'], { teamId: 'team-1', folderId: 'tf1' });
    await vi.waitFor(() => expect(toast.action).toHaveBeenCalledOnce());
    const offer = toast.action.mock.calls[0]![0];
    expect(offer.message).toBe('2 documents moved to “Specs”');
    offer.actions[0]!.onSelect();
    await vi.waitFor(() => expect(toast.success).toHaveBeenCalledWith('2 documents moved back'));
    expect(toast.success).toHaveBeenCalledOnce();
    expect(track).toHaveBeenCalledWith('Team', 'Moved', 'Undo');
  });

  it('says a selection sent into a team once, by the team, as one document says it with no Undo', async () => {
    vi.mocked(apiSetDocumentFolder).mockResolvedValue(undefined);
    const { moves, toast } = setup();
    void moves.moveDocumentsTo(['a', 'b'], { teamId: 'team-2', folderId: null });
    await vi.waitFor(() =>
      expect(toast.success).toHaveBeenCalledExactlyOnceWith('2 documents moved to “Research”'),
    );
    expect(toast.action).not.toHaveBeenCalled();
  });

  it('says team documents moved out once, where they went', async () => {
    vi.mocked(apiSetDocumentFolder).mockResolvedValue(undefined);
    const { moves, toast } = setup();
    void moves.moveDocumentsTo(['t1', 't2'], { teamId: 'team-2', folderId: 'tf1' });
    await vi.waitFor(() =>
      expect(toast.success).toHaveBeenCalledExactlyOnceWith('2 documents moved to “Specs”'),
    );
  });

  it.each([
    ['My Documents', null, null, 'My Documents'],
    ['a folder of their own', null, 'pf1', '“Plans”'],
    ['a team no longer listed', 'team-9', null, 'the team library'],
    ['a folder no longer listed', null, 'f9', 'the folder'],
    ['a team folder no longer listed', 'team-2', 'tf9', 'the folder'],
  ])('says team documents moved out to %s once', async (_, teamId, folderId, place) => {
    vi.mocked(apiSetDocumentFolder).mockResolvedValue(undefined);
    const { moves, toast } = setup();
    void moves.moveDocumentsTo(['t1', 't2'], { teamId, folderId });
    await vi.waitFor(() =>
      expect(toast.success).toHaveBeenCalledExactlyOnceWith(`2 documents moved to ${place}`),
    );
  });

  it.each([
    ['into a team', ['a', 'b'], { teamId: 'team-2', folderId: null }],
    ['within a team', ['t1', 't2'], { teamId: 'team-1', folderId: 'tf1' }],
    ['out of a team', ['t1', 't2'], { teamId: null, folderId: null }],
  ])('counts refusals %s once, with no toast per document', async (_, ids, dest) => {
    vi.mocked(apiSetDocumentFolder).mockRejectedValue(new Error('offline'));
    const { moves, toast } = setup();
    void moves.moveDocumentsTo(ids, dest);
    await vi.waitFor(() =>
      expect(toast.error).toHaveBeenCalledExactlyOnceWith(
        "2 documents couldn't be moved. Try again.",
      ),
    );
    expect(toast.success).not.toHaveBeenCalled();
  });
});
