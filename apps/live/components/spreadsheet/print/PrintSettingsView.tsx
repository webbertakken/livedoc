'use client';

// The print settings view (docs/specs/029-sheets/files-and-print.md "Print"): over the whole window, the pages on the
// left as they print and the settings on the right, on the page itself, a bar above with Cancel and Next (Export from
// Download › PDF, Keep from Keep a PDF copy in LiveDoc).
// What it says (making the PDF, a failure, a blocked print, a print too long, a sheet still loading) is in the bar,
// and holds Next back where it cannot run. Escape is Cancel; focus stays inside while it is open.
import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { Button, Portal, useFocusTrap } from '@livedoc/ui';
import { pageGeometry, type ResolvedPrint } from '@livedoc/sheets';
import type { PrintDocument } from '@/lib/spreadsheet/print/print-document';
import { KEEP_PDF_FAILED_COPY } from '@/lib/pdf-document/keep-pdf-copy';
import { PrintPagePreview } from './PrintPagePreview';

export const PRINT_SETTINGS_TITLE = 'Print settings';
export const PRINT_MAKING = 'Making the PDF…';
export const PRINT_FAILED = 'The PDF couldn’t be made. Try again.';
export const PRINT_BLOCKED =
  'Your browser blocked printing. Export the PDF and print it from there.';
export const PRINT_TOO_LONG =
  'This print is longer than 1,000 pages. Print fewer cells, or scale them down.';
export const PRINT_LOADING = 'The sheet is still loading. Try again in a moment.';

/** What the bar says, if anything: one of the words above, or a PDF copy not kept. */
export type PrintSaid = 'making' | 'failed' | 'blocked' | 'not-kept' | null;

/** Why the view is open: to print, to download the PDF, or to keep it as a PDF document. */
export type PrintPurpose = 'print' | 'export' | 'keep';

const CONFIRM_LABEL: Record<PrintPurpose, string> = {
  print: 'Next',
  export: 'Export',
  keep: 'Keep',
};

export function PrintSettingsView({
  purpose,
  draft,
  document: printed,
  said,
  loading,
  panel,
  breaking = null,
  onCancel,
  onConfirm,
  onExport,
}: {
  readonly purpose: PrintPurpose;
  readonly draft: ResolvedPrint;
  readonly document: PrintDocument;
  readonly said: PrintSaid;
  /** A sheet the print covers is still loading its rows. */
  readonly loading: boolean;
  readonly panel: ReactNode;
  /** The break view, shown in place of the pages and the settings while open. */
  readonly breaking?: ReactNode;
  readonly onCancel: () => void;
  /** Next, Export or Keep. */
  readonly onConfirm: () => void;
  /** Export from a blocked print. */
  readonly onExport: () => void;
}) {
  const root = useRef<HTMLDivElement | null>(null);
  useFocusTrap(root);
  const size = pageGeometry(draft);
  const message = !printed.ok
    ? PRINT_TOO_LONG
    : loading
      ? PRINT_LOADING
      : said === 'making'
        ? PRINT_MAKING
        : said === 'failed'
          ? PRINT_FAILED
          : said === 'blocked'
            ? PRINT_BLOCKED
            : said === 'not-kept'
              ? KEEP_PDF_FAILED_COPY
              : null;
  const held = !printed.ok || loading || said === 'making';
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    event.preventDefault();
    onCancel();
  };
  // On the page itself, over everything: the grid's own layers (the sheet bar) never show through.
  return (
    <Portal>
      <div
        ref={root}
        role="dialog"
        aria-modal="true"
        aria-label={PRINT_SETTINGS_TITLE}
        tabIndex={-1}
        onKeyDown={onKeyDown}
        data-print-settings={purpose}
        className="office-shell fixed inset-0 z-40 flex flex-col bg-(--office-ground) text-(--office-ink) outline-none"
      >
        {breaking ?? (
          <>
            <div className="flex min-h-14 shrink-0 flex-wrap items-center gap-3 border-b border-(--office-line) px-4 py-2">
              <h1 className="min-w-0 flex-1 truncate text-name">{PRINT_SETTINGS_TITLE}</h1>
              <p
                role="status"
                aria-live="polite"
                className={message ? 'text-supporting text-(--office-muted)' : 'sr-only'}
              >
                {message ?? ''}
              </p>
              {said === 'blocked' ? (
                <Button size="sm" variant="secondary" onClick={onExport}>
                  Export
                </Button>
              ) : null}
              <Button size="sm" variant="secondary" onClick={onCancel}>
                Cancel
              </Button>
              <Button size="sm" variant="primary" disabled={held} onClick={onConfirm}>
                {CONFIRM_LABEL[purpose]}
              </Button>
            </div>
            <div className="flex min-h-0 flex-1 flex-row phone:flex-col">
              <div
                className="flex min-h-0 flex-1 flex-col items-center gap-6 overflow-y-auto bg-(--office-toolbar) p-6"
                data-print-pages={printed.ok ? printed.count : 0}
              >
                {printed.ok
                  ? Array.from({ length: printed.count }, (_, index) => (
                      <PrintPagePreview
                        key={index}
                        number={index + 1}
                        count={printed.count}
                        size={size}
                        draw={printed.page}
                      />
                    ))
                  : null}
              </div>
              <section
                aria-label="Settings"
                className="flex w-80 shrink-0 flex-col overflow-y-auto border-l border-(--office-line) bg-(--office-menu) phone:max-h-[45vh] phone:w-full phone:border-t phone:border-l-0"
              >
                {panel}
              </section>
            </div>
          </>
        )}
      </div>
    </Portal>
  );
}
