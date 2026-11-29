import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DocumentListItem } from '@/lib/api-client';
import type { TeamDocumentRow } from '@/hooks/persistence/useTeamLibrariesSweep';
import { OFFLINE_OWNER_ID } from '@/lib/offline/offline-store';
import { moveDroppedDocuments } from './useExplorerDropTarget';

// docs/specs/013-workspace/folders.md "Drag-and-drop" and docs/specs/013-workspace/explorer-selection.md "Acting on
// the selection": a dropped document moves as a pick moves it; a selection dragged together moves as one batch.

const own = (id: string, folderId: string | null = null, ownerId = 'owner-1') =>
  ({ id, name: id, folderId, ownerId }) as DocumentListItem;
const team = (id: string) => ({ id, folderId: null, team: { id: 'team-1' } }) as TeamDocumentRow;

function explorer() {
  return {
    documents: [own('a'), own('b'), own('c', 'f1'), own('local', null, OFFLINE_OWNER_ID)],
    teamDocuments: [team('t1')],
    moveDocumentTo: vi.fn(),
    moveDocumentsTo: vi.fn(),
  };
}

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('moveDroppedDocuments', () => {
  it('moves one dropped document by itself, so its toast names it', () => {
    const e = explorer();
    moveDroppedDocuments(e, ['a'], { teamId: null, folderId: 'f1' });
    expect(e.moveDocumentTo).toHaveBeenCalledExactlyOnceWith('a', { teamId: null, folderId: 'f1' });
    expect(e.moveDocumentsTo).not.toHaveBeenCalled();
  });

  it('moves a selection as one batch, leaving out those already there', () => {
    const e = explorer();
    moveDroppedDocuments(e, ['a', 'b', 'c'], { teamId: null, folderId: 'f1' });
    expect(e.moveDocumentsTo).toHaveBeenCalledExactlyOnceWith(['a', 'b'], {
      teamId: null,
      folderId: 'f1',
    });
    expect(e.moveDocumentTo).not.toHaveBeenCalled();
  });

  it('moves the one left alone when the rest are already there or cannot go', () => {
    const e = explorer();
    moveDroppedDocuments(e, ['local', 't1', 'gone'], { teamId: 'team-1', folderId: 'tf1' });
    expect(e.moveDocumentTo).toHaveBeenCalledExactlyOnceWith('t1', {
      teamId: 'team-1',
      folderId: 'tf1',
    });
    expect(vi.mocked(console.warn)).toHaveBeenCalledWith(
      '[explorer-drop] unknown document=gone; nothing moved',
    );
  });

  it('moves nothing when nothing can go', () => {
    const e = explorer();
    moveDroppedDocuments(e, ['a', 'b'], { teamId: null, folderId: null });
    expect(e.moveDocumentTo).not.toHaveBeenCalled();
    expect(e.moveDocumentsTo).not.toHaveBeenCalled();
  });
});
