'use client';

// A bookmark's menu and the question before a delete (docs/specs/035-pdf-documents/document-tools.md "Changing
// bookmarks"): Rename, Set destination where it leads to a place, the four moves (each dimmed where it has nowhere to
// go, with its ⌥ key), and Delete; then "Delete "Part A" and the 4 bookmarks under it?" where bookmarks are under it.
import { useMemo } from 'react';
import {
  BookmarkMoves,
  Bookmarks,
  type BookmarkMove,
  type ShownBookmark,
} from '@livedoc/pdf-documents';
import { OfficeContextMenu } from '@/components/office/OfficeContextMenu';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import type { Point } from '@/lib/office/context-menu-place';
import { currentOfficePlatform } from '@/lib/office/office-platform';
import { shortcutTextOf } from '@/lib/office/shortcut-notation';
import {
  BOOKMARK_DELETE,
  BOOKMARK_MOVES,
  BOOKMARK_RENAME,
  BOOKMARK_SET_DESTINATION,
  PDF_BOOKMARK_COPY,
  pdfBookmarkMenu,
} from '@/lib/pdf-document/pdf-bookmark-menu';
import { PDF_SHORTCUTS } from '@/lib/pdf-document/pdf-shortcuts';

export function BookmarkRowMenu({
  outline,
  at,
  point,
  onRename,
  onSetDestination,
  onDelete,
  onMove,
  onClose,
}: {
  /** The outline shown, and the bookmark's index in it. */
  outline: readonly ShownBookmark[];
  at: number;
  point: Point;
  onRename: () => void;
  onSetDestination: () => void;
  onDelete: () => void;
  onMove: (move: BookmarkMove) => void;
  onClose: () => void;
}) {
  const shortcutOf = useMemo(() => shortcutTextOf(PDF_SHORTCUTS, currentOfficePlatform()), []);
  const bookmark = outline[at];
  if (!bookmark) return null;
  return (
    <OfficeContextMenu
      entries={pdfBookmarkMenu(Bookmarks.takesDestination(bookmark.target))}
      at={point}
      actions={{
        [BOOKMARK_RENAME]: { run: onRename },
        [BOOKMARK_SET_DESTINATION]: { run: onSetDestination },
        [BOOKMARK_DELETE]: { run: onDelete },
        ...Object.fromEntries(
          BOOKMARK_MOVES.map(({ id, move }) => [
            id,
            {
              run: () => onMove(move),
              disabled: BookmarkMoves.placeOf(outline, at, move) === null,
            },
          ]),
        ),
      }}
      shortcutOf={shortcutOf}
      onClose={onClose}
    />
  );
}

/** The question before deleting a bookmark with bookmarks under it; closed where `bookmark` is null. */
export function BookmarkDeleteAsk({
  bookmark,
  onDelete,
  onClose,
}: {
  bookmark: ShownBookmark | null;
  onDelete: () => void;
  onClose: () => void;
}) {
  return (
    <OfficeDialog
      open={bookmark !== null}
      onClose={onClose}
      title={PDF_BOOKMARK_COPY.deleteTitle}
      primary={{ label: PDF_BOOKMARK_COPY.delete, onPress: onDelete }}
    >
      <p className="text-body">
        {bookmark ? PDF_BOOKMARK_COPY.deleteAsk(bookmark.title, bookmark.under) : ''}
      </p>
    </OfficeDialog>
  );
}
