'use client';

// A bookmark's parts in Editing (docs/specs/035-pdf-documents/document-tools.md "Changing bookmarks"): its title as a
// field while it is renamed, and the ⋮ that opens its menu for the pointer (the keys reach it by Shift+F10).
import { useEffect, useRef, useState } from 'react';
import { lucideEllipsisVertical } from '@livedoc/icons/lucide';
import { PDF_NAME_MAX_CHARS } from '@livedoc/pdf-documents';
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
