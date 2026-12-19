'use client';

// A bookmark's parts in Editing (docs/specs/035-pdf-documents/document-tools.md "Changing bookmarks"): its title as a
// field while it is renamed, the ⋮ that opens its menu for the pointer (the keys reach it by Shift+F10), and the bar
// above the tree.
import { useEffect, useRef, useState } from 'react';
import {
  lucideChevronRight,
  lucideEllipsisVertical,
  lucideFoldVertical,
  lucidePlus,
  lucideUnfoldVertical,
} from '@livedoc/icons/lucide';
import {
  PDF_NAME_MAX_CHARS,
  type BookmarkDropSide,
  type BookmarkLook,
} from '@livedoc/pdf-documents';
import { colourName } from '@/components/colour/colour-options';
import { Glyph, Prims, Tooltip } from '@livedoc/ui';
import type { Point } from '@/lib/office/context-menu-place';
import { PDF_BOOKMARK_COPY } from '@/lib/pdf-document/pdf-bookmark-menu';

/** The title as a field: Enter or leaving it keeps the words typed, Escape keeps the title as it was (null). */
export function BookmarkRenameField({
  title,
  onDone,
}: {
  title: string;
  onDone: (typed: string | null) => void;
}) {
  const [typed, setTyped] = useState(title);
  const field = useRef<HTMLInputElement | null>(null);
  // Escape and Enter end the field before it blurs: the blur that follows does nothing more.
  const ended = useRef(false);

  useEffect(() => {
    field.current?.focus();
    field.current?.select();
  }, []);

  const end = (kept: string | null) => {
    if (ended.current) return;
    ended.current = true;
    onDone(kept);
  };

  return (
    <input
      ref={field}
      value={typed}
      maxLength={PDF_NAME_MAX_CHARS}
      aria-label={PDF_BOOKMARK_COPY.title}
      onChange={(event) => setTyped(event.target.value)}
      onClick={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === 'Enter') {
          event.preventDefault();
          end(typed);
        } else if (event.key === 'Escape') {
          event.preventDefault();
          end(null);
        }
      }}
      onBlur={() => end(typed)}
      className="h-row min-w-0 flex-1 rounded-control border border-(--office-line) bg-(--office-ground) px-2 text-body outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus)"
    />
  );
}

/** The ⋮ that opens a bookmark's menu under it: the pointer's; hidden from the keys, which use Shift+F10. */
export function BookmarkMoreButton({
  label,
  onMenu,
}: {
  label: string;
  onMenu: (at: Point) => void;
}) {
  return (
    <Tooltip label={label}>
      <button
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        data-pdf-bookmark-more=""
        onClick={(event) => {
          event.stopPropagation();
          const box = event.currentTarget.getBoundingClientRect();
          onMenu({ x: box.left, y: box.bottom });
        }}
        className="touch-target relative flex size-chip shrink-0 items-center justify-center rounded-control text-(--office-icon) opacity-0 outline-none group-hover:opacity-100 group-focus-within:opacity-100 hover:bg-(--office-hover) pointer-coarse:opacity-100"
      >
        <Glyph size={16} units={24}>
          <Prims prims={lucideEllipsisVertical} />
        </Glyph>
      </button>
    </Tooltip>
  );
}

const BAR_BUTTON =
  'touch-target relative flex h-row shrink-0 items-center gap-1 rounded-full whitespace-nowrap border border-(--office-line) px-3 text-body text-(--office-primary) outline-none hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus)';

/**
 * The bar above the tree: Add bookmark, in Editing; and Expand all, or Collapse all once every bookmark is unfolded,
 * in every mode where a bookmark has bookmarks under it. Nothing where neither is offered.
 */
export function BookmarkTreeBar({
  add,
  fold,
}: {
  add: { readonly first: boolean; readonly onAdd: () => void } | null;
  fold: { readonly allOpen: boolean; readonly onToggle: () => void } | null;
}) {
  if (!add && !fold) return null;
  const foldLabel = fold?.allOpen ? PDF_BOOKMARK_COPY.collapseAll : PDF_BOOKMARK_COPY.expandAll;
  return (
    <div className="flex items-center gap-2 px-2 py-2">
      {add ? (
        <button type="button" onClick={add.onAdd} className={BAR_BUTTON} data-pdf-bookmark-add="">
          <Glyph size={16} units={24}>
            <Prims prims={lucidePlus} />
          </Glyph>
          {add.first ? PDF_BOOKMARK_COPY.addFirst : PDF_BOOKMARK_COPY.add}
        </button>
      ) : null}
      <span className="flex-1" />
      {fold ? (
        <Tooltip label={foldLabel}>
          <button
            type="button"
            aria-label={foldLabel}
            onClick={fold.onToggle}
            className="touch-target relative flex size-row shrink-0 items-center justify-center rounded-full text-(--office-icon) outline-none hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus)"
            data-pdf-bookmark-fold-all=""
          >
            <Glyph size={16} units={24}>
              <Prims prims={fold.allOpen ? lucideFoldVertical : lucideUnfoldVertical} />
            </Glyph>
          </button>
        </Tooltip>
      ) : null}
    </div>
  );
}

/** The chevron that folds and unfolds a bookmark with bookmarks under it: the pointer's; the keys use → and ←. */
export function BookmarkFold({
  at,
  folds,
  open,
  onToggle,
}: {
  at: number;
  folds: boolean;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <span
      aria-hidden="true"
      data-pdf-bookmark-fold={folds ? at : undefined}
      onClick={(event) => {
        if (!folds) return;
        event.stopPropagation();
        onToggle();
      }}
      className={`flex size-chip shrink-0 items-center justify-center rounded-control text-(--office-icon) ${
        folds ? 'hover:bg-(--office-hover)' : 'invisible'
      }`}
    >
      <Glyph size={16} units={24}>
        <g transform={open ? 'rotate(90 12 12)' : undefined}>
          <Prims prims={lucideChevronRight} />
        </g>
      </Glyph>
    </span>
  );
}

/** The line a dragged bookmark would land on, before or after a row; a drop inside rings the row instead. */
export function BookmarkDropLine({ side }: { side: BookmarkDropSide }) {
  if (side === 'inside') return null;
  return (
    <span
      aria-hidden="true"
      data-pdf-bookmark-drop={side}
      className={`pointer-events-none absolute right-0 left-0 h-0.5 bg-(--office-focus) ${
        side === 'before' ? 'top-0' : 'bottom-0'
      }`}
    />
  );
}

/**
 * A bookmark's title in its look: bold and italic as the file or a change says; a colour of its own as a dot before
 * it, named to a screen reader, the title keeping the panel's ink so it reads in both schemes.
 */
export function BookmarkTitle({ title, look }: { title: string; look: BookmarkLook }) {
  return (
    <>
      {look.colour ? (
        <span
          role="img"
          aria-label={PDF_BOOKMARK_COPY.colourOf(colourName(look.colour))}
          data-pdf-bookmark-colour={look.colour}
          className="size-2.5 shrink-0 rounded-full border border-(--office-line)"
          style={{ background: look.colour }}
        />
      ) : null}
      <span
        className={`min-w-0 flex-1 truncate ${look.bold ? 'font-semibold' : ''} ${look.italic ? 'italic' : ''}`}
      >
        {title}
      </span>
    </>
  );
}
