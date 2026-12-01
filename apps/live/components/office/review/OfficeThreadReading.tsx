'use client';

// A reader's own marks on a thread's card (docs/specs/035-pdf-documents/comments.md "Threads": Unread, Mark as unread;
// "The comments panel": A tick): an Unread chip while it holds a comment they have not seen, **Tick** (⇧K) pressed
// while ticked, and **Mark as unread** on a read thread holding another's comment. Theirs alone: nothing here reaches
// anyone else.
import { HoverCard } from '@livedoc/ui';

/** What a card shows of its reader's reading, and what they may do with it. */
export type OfficeThreadReadingState = {
  readonly unread: boolean;
  readonly ticked: boolean;
  readonly onTick: () => void;
  /** Absent where there is nothing to make unread: it is unread, or holds none of another's comments. */
  readonly onMarkUnread?: () => void;
};

const ICON_BUTTON =
  'relative touch-target inline-flex size-row cursor-pointer items-center justify-center rounded-control text-slate-600 outline-none transition hover:bg-slate-100 hover:text-slate-900 focus-visible:ring-2 focus-visible:ring-(--office-focus) aria-pressed:text-(--office-primary) dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white';

/** A reader's tick: a ticked box, never the Resolved check alone. */
export function TickGlyph({ size = 14 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      aria-hidden
    >
      <rect x={3} y={3} width={18} height={18} rx={3} />
      <path d="m8 12 3 3 5-6" />
    </svg>
  );
}

/** The unread dot, named for a screen reader. */
export function UnreadDot() {
  return (
    <span className="inline-flex size-2 shrink-0 rounded-full bg-brand-500">
      <span className="sr-only">Unread</span>
    </span>
  );
}

export function OfficeThreadReading({ reading }: { reading: OfficeThreadReadingState }) {
  return (
    <span className="inline-flex items-center gap-1">
      {reading.unread ? (
        <span className="inline-flex h-chip items-center gap-1 rounded-full bg-brand-50 px-2 text-supporting text-brand-700 dark:bg-brand-500/15 dark:text-brand-300">
          <span aria-hidden className="inline-flex size-2 rounded-full bg-brand-500" />
          Unread
        </span>
      ) : null}
      {reading.onMarkUnread ? (
        <HoverCard title="Mark as unread">
          <button
            type="button"
            aria-label="Mark as unread"
            onClick={(event) => {
              event.stopPropagation();
              reading.onMarkUnread?.();
            }}
            className={ICON_BUTTON}
          >
            <span
              aria-hidden
              className="inline-flex size-icon-chevron rounded-full border-2 border-current"
            />
          </button>
        </HoverCard>
      ) : null}
      <HoverCard title="Tick" description="⇧K">
        <button
          type="button"
          aria-label="Tick"
          aria-pressed={reading.ticked}
          aria-keyshortcuts="Shift+K"
          onClick={reading.onTick}
          className={ICON_BUTTON}
        >
          <TickGlyph />
        </button>
      </HoverCard>
    </span>
  );
}
