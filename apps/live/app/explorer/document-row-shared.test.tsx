// @vitest-environment jsdom

// The document menu's Delete is an ordinary verb now: a delete goes to the
// Trash for 30 days (docs/specs/013-workspace/trash.md), so it is not painted red.

import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DocumentActionsMenu, documentDragProps } from './document-row-shared';
import { DOCUMENT_DRAG_MIME, DOCUMENTS_DRAG_MIME } from '@/components/panels/explorer-drag-mime';
import type { PaneDocument } from './views';

afterEach(cleanup);

const DOC = { id: 'd', name: 'Plan', ownerId: 'me', savedAt: 1 } as unknown as PaneDocument;

describe('DocumentActionsMenu', () => {
  it('offers Delete in the ordinary colour, not red', () => {
    const anchor = document.createElement('button');
    document.body.appendChild(anchor);
    render(
      <DocumentActionsMenu
        document={DOC}
        anchor={anchor}
        ownerId="me"
        onClose={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    const del = screen.getByRole('menuitem', { name: 'Delete' });
    expect(del.className).not.toMatch(/rose|red/);
    expect(del.innerHTML).not.toMatch(/rose|red-/);
  });
});

// docs/specs/013-workspace/folders.md "Drag-and-drop" and explorer-selection.md "Acting on the selection".
describe('documentDragProps', () => {
  const dragStart = (props: ReturnType<typeof documentDragProps>) => {
    const data = new Map<string, string>();
    const setDragImage = vi.fn();
    const dataTransfer = { setData: (t: string, v: string) => data.set(t, v), setDragImage };
    props.onDragStart!({ dataTransfer } as unknown as React.DragEvent);
    return { data, setDragImage };
  };

  it('drags one document alone, with its own picture', () => {
    const { data, setDragImage } = dragStart(documentDragProps(DOC, false));
    expect(data.get(DOCUMENT_DRAG_MIME)).toBe('d');
    expect(data.has(DOCUMENTS_DRAG_MIME)).toBe(false);
    expect(setDragImage).not.toHaveBeenCalled();
  });

  it('drags the selection it is in, showing their count', () => {
    const together = [
      { id: 'd', localOnly: false },
      { id: 'e', localOnly: false },
    ];
    const { data, setDragImage } = dragStart(documentDragProps(DOC, false, together));
    expect(data.get(DOCUMENTS_DRAG_MIME)).toBe('d\ne');
    expect((setDragImage.mock.calls[0]![0] as HTMLElement).textContent).toBe('2 documents');
  });

  it('drags nothing shared with the reader, nor one being renamed', () => {
    expect(documentDragProps(DOC, true)).toEqual({});
    const shared = { ...DOC, shared: { ownerName: 'Ada' } } as unknown as PaneDocument;
    expect(documentDragProps(shared, false)).toEqual({});
  });
});
