'use client';

// Dragging a bookmark in the Bookmarks tab (docs/specs/035-pdf-documents/document-tools.md "Changing bookmarks": Drag):
// a bookmark dropped on the top quarter of another goes before it, on the bottom quarter after it, on the middle last
// under it; where it may not go, the drop is refused and nothing is shown. Only a bookmark that may be changed drags.
import { useRef, useState, type DragEvent } from 'react';
import {
  BookmarkMoves,
  type BookmarkDropSide,
  type BookmarkPlace,
  type ShownBookmark,
} from '@livedoc/pdf-documents';

/** Where a drop would land, shown while a bookmark is dragged over another. */
export type PdfBookmarkDropShown = { readonly at: number; readonly side: BookmarkDropSide };

/** The share of a row's height, at its top and its bottom, that drops before or after it. */
export const PDF_BOOKMARK_DROP_EDGE = 0.25;

/** The kind a dragged bookmark is carried as: a drag from elsewhere is never taken for one. */
const BOOKMARK_DRAG = 'application/x-livedoc-pdf-bookmark';

/** The side of a row a pointer at `y` stands on: its top quarter, bottom quarter, or the middle. */
export function pdfBookmarkDropSide(y: number, top: number, height: number): BookmarkDropSide {
  const edge = height * PDF_BOOKMARK_DROP_EDGE;
  if (y < top + edge) return 'before';
  if (y > top + height - edge) return 'after';
  return 'inside';
}

/** A row's drag handlers, for a bookmark at its index in the outline shown. */
export type PdfBookmarkDragProps = {
  draggable?: true;
  onDragStart?: (event: DragEvent<HTMLElement>) => void;
  onDragEnd?: () => void;
  onDragOver: (event: DragEvent<HTMLElement>) => void;
  onDragLeave: () => void;
  onDrop: (event: DragEvent<HTMLElement>) => void;
};

export function usePdfBookmarkDrag({
  outline,
  enabled,
  onDrop,
}: {
  outline: readonly ShownBookmark[];
  /** Whether bookmarks drag at all: in Editing, for a session that may change them. */
  enabled: boolean;
  onDrop: (from: number, place: BookmarkPlace) => void;
}): {
  readonly over: PdfBookmarkDropShown | null;
  readonly rowProps: (at: number) => PdfBookmarkDragProps;
} {
  const dragged = useRef<number | null>(null);
  const [over, setOver] = useState<PdfBookmarkDropShown | null>(null);

  const placeAt = (event: DragEvent<HTMLElement>, at: number) => {
    const from = dragged.current;
    if (from === null || !event.dataTransfer.types.includes(BOOKMARK_DRAG)) return null;
    const box = event.currentTarget.getBoundingClientRect();
    const side = pdfBookmarkDropSide(event.clientY, box.top, box.height);
    const place = BookmarkMoves.dropPlace(outline, from, at, side);
    return place ? { from, side, place } : null;
  };

  const rowProps = (at: number): PdfBookmarkDragProps => {
    const drops = {
      onDragOver: (event: DragEvent<HTMLElement>) => {
        const found = placeAt(event, at);
        if (!found) {
          if (over?.at === at) setOver(null);
          return;
        }
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        if (over?.at !== at || over.side !== found.side) setOver({ at, side: found.side });
      },
      onDragLeave: () => setOver((now) => (now?.at === at ? null : now)),
      onDrop: (event: DragEvent<HTMLElement>) => {
        const found = placeAt(event, at);
        setOver(null);
        if (!found) return;
        event.preventDefault();
        dragged.current = null;
        onDrop(found.from, found.place);
      },
    };
    if (!enabled || !outline[at]?.id) return drops;
    return {
      ...drops,
      draggable: true,
      onDragStart: (event) => {
        dragged.current = at;
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData(BOOKMARK_DRAG, outline[at]!.id!);
      },
      onDragEnd: () => {
        dragged.current = null;
        setOver(null);
      },
    };
  };

  return { over, rowProps };
}
