import { describe, expect, it, vi } from 'vitest';
import {
  DOCUMENT_DRAG_MIME,
  DOCUMENT_LOCAL_ONLY_DRAG_MIME,
  DOCUMENTS_DRAG_MIME,
  FOLDER_DRAG_MIME,
  draggedDocumentIds,
  startDocumentDrag,
  explorerDragKind,
  folderDragProps,
} from './explorer-drag-mime';

// docs/specs/013-workspace/explorer-structure.md "Dragging to the Trash": a folder drags under its own type, only the
// reader's own and never mid-rename; a drag is read as a document, a folder or neither from its types.

describe('folderDragProps', () => {
  it("makes one of the reader's own folders a drag source carrying its id under the folder type", () => {
    const props = folderDragProps({ id: 'f1', teamId: null }, false);
    expect(props.draggable).toBe(true);
    const setData = vi.fn();
    const dataTransfer = { setData, effectAllowed: 'none' } as unknown as DataTransfer;
    props.onDragStart!({ dataTransfer } as React.DragEvent);
    expect(setData).toHaveBeenCalledWith(FOLDER_DRAG_MIME, 'f1');
    expect(dataTransfer.effectAllowed).toBe('move');
  });

  it("drags neither a team's folder nor one being renamed", () => {
    expect(folderDragProps({ id: 'f1', teamId: 't1' }, false)).toEqual({});
    expect(folderDragProps({ id: 'f1', teamId: null }, true)).toEqual({});
  });
});

describe('explorerDragKind', () => {
  it('reads a document, a folder, or neither', () => {
    expect(explorerDragKind([DOCUMENT_DRAG_MIME])).toBe('document');
    expect(explorerDragKind([FOLDER_DRAG_MIME])).toBe('folder');
    expect(explorerDragKind(['text/plain', 'Files'])).toBeNull();
  });
});

// docs/specs/013-workspace/explorer-selection.md "Acting on the selection": dragging a selected document drags them all.
describe('startDocumentDrag', () => {
  const recorder = () => {
    const data = new Map<string, string>();
    const dataTransfer = {
      setData: (t: string, v: string) => data.set(t, v),
      effectAllowed: 'none',
    } as unknown as DataTransfer;
    return { data, dataTransfer };
  };

  it('carries one document under its type, and whether it lives only in this browser', () => {
    const { data, dataTransfer } = recorder();
    startDocumentDrag(dataTransfer, { id: 'd1', localOnly: true });
    expect([...data.keys()]).toEqual([DOCUMENT_DRAG_MIME, DOCUMENT_LOCAL_ONLY_DRAG_MIME]);
    expect(data.get(DOCUMENT_DRAG_MIME)).toBe('d1');
    expect(dataTransfer.effectAllowed).toBe('move');
  });

  it('carries a selection together, the dragged one first, local-only if any is', () => {
    const { data, dataTransfer } = recorder();
    startDocumentDrag(dataTransfer, { id: 'b', localOnly: false }, [
      { id: 'a', localOnly: false },
      { id: 'b', localOnly: false },
      { id: 'c', localOnly: true },
    ]);
    expect(data.get(DOCUMENT_DRAG_MIME)).toBe('b');
    expect(data.get(DOCUMENTS_DRAG_MIME)).toBe('b\na\nc');
    expect(data.has(DOCUMENT_LOCAL_ONLY_DRAG_MIME)).toBe(true);
  });

  it('carries one alone when the selection holds only it', () => {
    const { data, dataTransfer } = recorder();
    startDocumentDrag(dataTransfer, { id: 'a', localOnly: false }, [{ id: 'a', localOnly: false }]);
    expect(data.has(DOCUMENTS_DRAG_MIME)).toBe(false);
  });
});

describe('draggedDocumentIds', () => {
  const reading = (data: Record<string, string>) =>
    ({ getData: (t: string) => data[t] ?? '' }) as unknown as DataTransfer;

  it('reads a selection, one document, or none', () => {
    expect(
      draggedDocumentIds(reading({ [DOCUMENTS_DRAG_MIME]: 'b\na', [DOCUMENT_DRAG_MIME]: 'b' })),
    ).toEqual(['b', 'a']);
    expect(draggedDocumentIds(reading({ [DOCUMENT_DRAG_MIME]: 'd1' }))).toEqual(['d1']);
    expect(draggedDocumentIds(reading({}))).toEqual([]);
  });
});
