'use client';

// The notice bar under a PDF's toolbar (docs/specs/035-pdf-documents/reading-surface.md "Notices"): an info glyph, one
// sentence about the file, its action, and Dismiss for this open; a polite status, in the shell's tokens.
import { lucideInfo, lucideX } from '@livedoc/icons/lucide';
import { Glyph, Prims, Tooltip } from '@livedoc/ui';

export function PdfNoticeBar({
  sentence,
  spoken,
  action,
  onAction,
  onDismiss,
}: {
  sentence: string;
  /** What a screen reader is told, where it is told less often than the sentence changes. */
  spoken?: string;
  /** None for a notice that only tells, as one of work under way. */
  action?: string;
  onAction?: () => void;
  /** None for a notice that stays while what it says goes on. */
  onDismiss?: () => void;
}) {
  return (
    <div
      role="status"
      data-region="notice"
      className="flex min-h-10 items-center gap-3 border-b border-(--office-line) bg-(--office-toolbar) px-4 py-1.5 text-body text-(--office-ink)"
    >
      <Glyph size={16} units={24} aria-hidden="true" className="shrink-0 text-(--office-icon)">
        <Prims prims={lucideInfo} />
      </Glyph>
      <p className="min-w-0 flex-1" aria-hidden={spoken === undefined ? undefined : true}>
        {sentence}
      </p>
      {spoken === undefined ? null : <span className="sr-only">{spoken}</span>}
      {action && onAction ? (
        <button
          type="button"
          onClick={onAction}
          className="relative shrink-0 rounded-control px-2 py-1 touch-target-y text-(--office-primary) outline-none hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus)"
        >
          {action}
        </button>
      ) : null}
      {onDismiss ? (
        <Tooltip label="Dismiss">
          <button
            type="button"
            aria-label="Dismiss"
            onClick={onDismiss}
            className="relative flex size-row shrink-0 items-center justify-center rounded-control text-(--office-icon) outline-none touch-target hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus)"
          >
            <Glyph size={16} units={24} aria-hidden="true">
              <Prims prims={lucideX} />
            </Glyph>
          </button>
        </Tooltip>
      ) : null}
    </div>
  );
}
