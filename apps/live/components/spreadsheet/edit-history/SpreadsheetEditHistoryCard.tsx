'use client';

// A cell's edit history (docs/specs/029-sheets/review.md "A cell's edit history"): a card at the cell stepping back
// through what each write left in it, newest first, ◀ and ▶ between them (← and → too), each step its writer's dot and
// name, when, and the value as text, "Formatting changed", "Note changed" or "Cleared" (D556), each announced (D557).
// The oldest step of a trimmed history says so (D555). Escape or a press elsewhere closes it.
import { useLayoutEffect, useRef, useState, type FocusEvent, type KeyboardEvent } from 'react';
import type { SheetCellHistoryDto } from '@livedoc/api-schema';
import { OfficePopup } from '@/components/office/OfficePopup';
import { VERSION_NO_COLOUR, VERSION_SOMEONE } from '@/lib/office/office-version-list';
import type { Box } from '@/lib/office/popup-place';
import type { ScreenCellBox } from '../active-cell-box';

/** What the card says (default copy, D555, D556). */
export const EDIT_HISTORY_COPY = {
  title: 'Edit history',
  none: 'No edit history',
  loading: 'Loading edit history…',
  failed: 'Edit history couldn’t be loaded. Try again.',
  trimmed: 'Earlier edits aren’t kept.',
  format: 'Formatting changed',
  note: 'Note changed',
  cleared: 'Cleared',
  older: 'Older edit',
  newer: 'Newer edit',
} as const;

const COLOUR = /^#[0-9a-f]{6}$/i;
const when = (at: number) =>
  new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' }).format(at);

export function SpreadsheetEditHistoryCard({
  cell,
  history,
  failed,
  textOf,
  onClose,
}: {
  // The cell's box on the screen.
  cell: ScreenCellBox;
  /** The cell's history; null while it loads. */
  history: SheetCellHistoryDto | null;
  failed: boolean;
  /** A step's value as text: its input as typed, a formula in A1 from the sheet now. */
  textOf: (cell: { input: string | null; format: string | null }) => string;
  /** Closes the card; `toGrid` when the keys go back to the grid (Escape). */
  onClose: (toGrid: boolean) => void;
}) {
  const [index, setIndex] = useState(0);
  const card = useRef<HTMLDivElement>(null);
  const anchor: Box = { left: cell.right + 2, top: cell.top, bottom: cell.bottom };
  useLayoutEffect(() => card.current?.focus({ preventScroll: true }), []);
  const steps = history?.steps ?? [];
  const step = steps[index] ?? null;
  const go = (by: 1 | -1) => setIndex((i) => Math.min(Math.max(i + by, 0), steps.length - 1));
  // A button pressed to the end dims itself, and a dimmed button drops the focus: the card takes it first.
  const press = (by: 1 | -1) => {
    const next = Math.min(Math.max(index + by, 0), steps.length - 1);
    if (next === 0 || next === steps.length - 1) card.current?.focus({ preventScroll: true });
    go(by);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose(true);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      go(e.key === 'ArrowLeft' ? 1 : -1);
    }
  };
  // A press elsewhere closes it; one inside (its arrows) keeps it.
  const onBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (!card.current?.contains(e.relatedTarget)) onClose(false);
  };
  const what = !step
    ? ''
    : step.what === 'format'
      ? EDIT_HISTORY_COPY.format
      : step.what === 'note'
        ? EDIT_HISTORY_COPY.note
        : step.what === 'cleared' || !step.cell
          ? EDIT_HISTORY_COPY.cleared
          : textOf(step.cell);
  const colour =
    step?.editor.color && COLOUR.test(step.editor.color) ? step.editor.color : VERSION_NO_COLOUR;
  const said = !history
    ? failed
      ? EDIT_HISTORY_COPY.failed
      : EDIT_HISTORY_COPY.loading
    : !step
      ? EDIT_HISTORY_COPY.none
      : `${what}, ${step.editor.name ?? VERSION_SOMEONE}${step.at === null ? '' : `, ${when(step.at)}`}`;
  return (
    <OfficePopup anchor={anchor}>
      <div
        ref={card}
        role="dialog"
        aria-label={EDIT_HISTORY_COPY.title}
        tabIndex={-1}
        data-sheet-edit-history=""
        onKeyDown={onKeyDown}
        onBlur={onBlur}
        className="w-64 rounded-menu border border-(--office-line) bg-(--office-menu) p-3 text-body text-(--office-ink) shadow-lg outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus)"
      >
        <p aria-live="polite" className="sr-only">
          {said}
        </p>
        {!history || !step ? (
          <p className="text-(--office-muted)">{said}</p>
        ) : (
          <>
            <div className="flex items-center gap-2">
              <span
                aria-hidden
                className="inline-block size-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: colour }}
              />
              <span className="min-w-0 flex-1 truncate font-medium">
                {step.editor.name ?? VERSION_SOMEONE}
              </span>
              <button
                type="button"
                aria-label={EDIT_HISTORY_COPY.older}
                disabled={index >= steps.length - 1}
                onClick={() => press(1)}
                className="rounded-control px-1 py-0.5 hover:bg-(--office-hover) disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus)"
              >
                ◀
              </button>
              <button
                type="button"
                aria-label={EDIT_HISTORY_COPY.newer}
                disabled={index === 0}
                onClick={() => press(-1)}
                className="rounded-control px-1 py-0.5 hover:bg-(--office-hover) disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus)"
              >
                ▶
              </button>
            </div>
            {step.at !== null ? (
              <p className="mt-0.5 text-supporting text-(--office-muted)">{when(step.at)}</p>
            ) : null}
            <p data-edit-history-value="" className="mt-2 break-words">
              {what}
            </p>
            {history.trimmed && index === steps.length - 1 ? (
              <p className="mt-2 text-supporting text-(--office-muted)">
                {EDIT_HISTORY_COPY.trimmed}
              </p>
            ) : null}
          </>
        )}
      </div>
    </OfficePopup>
  );
}
