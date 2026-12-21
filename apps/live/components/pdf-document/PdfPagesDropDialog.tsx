'use client';

// A PDF dropped on the pages (docs/specs/035-pdf-documents/files-print-and-sync.md "From an open PDF document"):
// named for the file, it asks Open as a new document, chosen as it opens, or, where pages may be inserted here,
// Insert its pages here. Enter does what is chosen; Escape closes it and nothing is done.
import { useId, useState } from 'react';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import type { PdfPagesDrop } from '@/lib/pdf-document/usePdfPagesDrop';
import { PAGES_OPTION, PAGES_RADIO } from './PdfPagesChoice';

export const PdfPagesDropCopy = {
  title: (name: string) => `Open “${name}”`,
  open: 'Open as a new document',
  insert: 'Insert its pages here',
} as const;

type Choice = 'open' | 'insert';

function Asked({ drop, name }: { drop: PdfPagesDrop; name: string }) {
  const group = useId();
  const [choice, setChoice] = useState<Choice>('open');
  const go = choice === 'insert' && drop.mayInsert ? drop.insertHere : drop.openAsDocument;
  const option = (value: Choice, label: string) => (
    <label className={PAGES_OPTION}>
      <input
        type="radio"
        name={group}
        className={PAGES_RADIO}
        checked={choice === value}
        onChange={() => setChoice(value)}
      />
      {label}
    </label>
  );
  return (
    <OfficeDialog
      open
      onClose={drop.cancel}
      title={PdfPagesDropCopy.title(name)}
      primary={{ label: choice === 'insert' ? 'Insert' : 'Open', onPress: go }}
    >
      {drop.mayInsert ? (
        <fieldset className="grid gap-1">
          <legend className="sr-only">What to do with it</legend>
          {option('open', PdfPagesDropCopy.open)}
          {option('insert', PdfPagesDropCopy.insert)}
        </fieldset>
      ) : (
        <p className="text-body">{PdfPagesDropCopy.open}.</p>
      )}
    </OfficeDialog>
  );
}

export function PdfPagesDropDialog({ drop }: { drop: PdfPagesDrop }) {
  // Each drop asks afresh: the dialog is drawn anew for it.
  return drop.dropped ? <Asked drop={drop} name={drop.dropped.file.name} /> : null;
}
