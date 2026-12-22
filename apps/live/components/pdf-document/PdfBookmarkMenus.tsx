'use client';

// A bookmark's menu, its Look… dialog, and the question before a delete (docs/specs/035-pdf-documents/
// document-tools.md "Changing bookmarks"): Rename, Set destination where it leads to a place, Look…, the four
// moves (each dimmed where it has nowhere to go, with its ⌥ key), and Delete; then "Delete "Part A" and the 4
// bookmarks under it?" where bookmarks are under it.
import { useMemo, useState } from 'react';
import {
  BookmarkMoves,
  Bookmarks,
  type BookmarkLook,
  type BookmarkMove,
  type ShownBookmark,
} from '@livedoc/pdf-documents';
import { OfficeContextMenu } from '@/components/office/OfficeContextMenu';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import {
  OFFICE_NO_COLOUR,
  OfficeDialogColourField,
} from '@/components/office/OfficeDialogColourField';
import { PANEL_CHECK, PANEL_CHECK_ROW } from '@/components/text-document/TextDocumentPanelFields';
import type { Point } from '@/lib/office/context-menu-place';
import { currentOfficePlatform } from '@/lib/office/office-platform';
import { shortcutTextOf } from '@/lib/office/shortcut-notation';
import {
  BOOKMARK_DELETE,
  BOOKMARK_LOOK,
  BOOKMARK_MOVES,
  BOOKMARK_RENAME,
  BOOKMARK_SET_ADDRESS,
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
  onSetAddress,
  onDelete,
  onLook,
  onMove,
  onClose,
}: {
  /** The outline shown, and the bookmark's index in it. */
  outline: readonly ShownBookmark[];
  at: number;
  point: Point;
  onRename: () => void;
  onSetDestination: () => void;
  onSetAddress: () => void;
  onDelete: () => void;
  onLook: () => void;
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
        [BOOKMARK_SET_ADDRESS]: { run: onSetAddress },
        [BOOKMARK_DELETE]: { run: onDelete },
        [BOOKMARK_LOOK]: { run: onLook },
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

const COLOUR_FIELD =
  'h-field rounded-control border border-(--office-line) bg-transparent px-2 text-body text-(--office-ink) outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus) pointer-coarse:h-11';

/**
 * Look…: Bold and Italic ticks and a Colour from the one colour picker, Automatic leading (document-tools.md
 * "Changing bookmarks": Look); Apply makes what changed one step. Closed where `bookmark` is null.
 */
export function BookmarkLookDialog({
  bookmark,
  onApply,
  onClose,
}: {
  bookmark: ShownBookmark | null;
  onApply: (look: BookmarkLook) => void;
  onClose: () => void;
}) {
  // What is chosen, held with the bookmark it was chosen for: another bookmark opened starts from its own look.
  const [held, setHeld] = useState<{ id: string | null; look: BookmarkLook } | null>(null);
  const chosen = held && bookmark && held.id === bookmark.id ? held.look : bookmark?.look;
  const choose = (change: Partial<BookmarkLook>) => {
    if (bookmark && chosen) setHeld({ id: bookmark.id, look: { ...chosen, ...change } });
  };
  const tick = (key: 'bold' | 'italic', label: string) => (
    <label className={PANEL_CHECK_ROW}>
      <input
        type="checkbox"
        className={PANEL_CHECK}
        checked={chosen?.[key] ?? false}
        onChange={(event) => choose({ [key]: event.target.checked })}
      />
      {label}
    </label>
  );
  return (
    <OfficeDialog
      open={bookmark !== null}
      onClose={() => {
        setHeld(null);
        onClose();
      }}
      title={PDF_BOOKMARK_COPY.lookTitle}
      primary={{
        label: PDF_BOOKMARK_COPY.apply,
        onPress: () => {
          if (chosen) onApply(chosen);
          setHeld(null);
        },
      }}
    >
      <div className="flex flex-col gap-3" data-pdf-bookmark-look="">
        {tick('bold', PDF_BOOKMARK_COPY.bold)}
        {tick('italic', PDF_BOOKMARK_COPY.italic)}
        <div className="flex items-center gap-3">
          <span className="w-20 shrink-0 text-body">{PDF_BOOKMARK_COPY.colour}</span>
          <OfficeDialogColourField
            label={PDF_BOOKMARK_COPY.colour}
            value={chosen?.colour ?? OFFICE_NO_COLOUR}
            leading={PDF_BOOKMARK_COPY.automatic}
            className={COLOUR_FIELD}
            onPick={(picked) =>
              choose({ colour: picked === OFFICE_NO_COLOUR ? null : picked.toLowerCase() })
            }
          />
        </div>
      </div>
    </OfficeDialog>
  );
}
