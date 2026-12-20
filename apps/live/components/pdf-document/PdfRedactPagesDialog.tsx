'use client';

// Tools > Redact > Mark pages…'s dialog (docs/specs/035-pdf-documents/redaction-and-protection.md "A redaction mark"):
// the pages as Print asks them, starting at Current page, and Mark; while the pages are read and marked the primary says
// "Marking…" and waits.
import { OfficeDialog } from '@/components/office/OfficeDialog';
import type { PdfRedactingPages } from '@/lib/pdf-document/usePdfRedactPages';
import { PdfPagesChoice, usePagesChoice } from './PdfPagesChoice';

export const MARK_PAGES_TITLE = 'Mark pages for redaction';

export function PdfRedactPagesDialog({
  redacting,
  count,
  current,
  labels,
}: {
  redacting: PdfRedactingPages;
  // The pages in the file, the one in view by its index, and each page's label.
  count: number;
  current: number;
  labels: readonly (string | null)[];
}) {
  if (!redacting.asking) return null;
  return <MarkPages redacting={redacting} count={count} current={current} labels={labels} />;
}

// Mounted only while open, so the choice starts afresh at Current page each time.
function MarkPages({
  redacting,
  count,
  current,
  labels,
}: {
  redacting: PdfRedactingPages;
  count: number;
  current: number;
  labels: readonly (string | null)[];
}) {
  const pages = usePagesChoice(count, current, labels, 'current');
  const mark = () => {
    const chosen = pages.chosen();
    if (chosen !== undefined) redacting.mark(chosen);
  };
  return (
    <OfficeDialog
      open
      onClose={redacting.cancel}
      title={MARK_PAGES_TITLE}
      primary={{
        label: redacting.busy ? 'Marking…' : 'Mark',
        onPress: mark,
        disabled: redacting.busy,
      }}
    >
      <PdfPagesChoice choice={pages} rangeLabel="Pages to mark" />
    </OfficeDialog>
  );
}
