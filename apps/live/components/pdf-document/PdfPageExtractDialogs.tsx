'use client';

// Extracting pages' dialog (docs/specs/035-pdf-documents/organising-pages.md "Deleting, extracting and replacing":
// Extract): Extract pages, as one PDF document or one a page, and Delete pages after extracting where an Editor in
// Editing may, dimmed with its reason where every page is extracted; Extract reads "Extracting…" while the documents
// are made; and a polite status saying what was made.
import { useId, useState } from 'react';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import { PdfPageExtractsCopy, type PdfExtractAs } from '@/lib/pdf-document/pdf-page-extract';
import type { PdfExtractAsking, PdfPageExtracts } from '@/lib/pdf-document/usePdfPageExtracts';
import { PAGES_OPTION, PAGES_RADIO } from './PdfPagesChoice';

const AS: readonly PdfExtractAs[] = ['one', 'each'];

export function PdfPageExtractDialogs({ extracts }: { extracts: PdfPageExtracts }) {
  return (
    <>
      {extracts.asking ? <ExtractPagesDialog extracts={extracts} asking={extracts.asking} /> : null}
      <p aria-live="polite" aria-atomic="true" className="sr-only" data-pdf-pages-extracted-said="">
        {extracts.said}
      </p>
    </>
  );
}

function ExtractPagesDialog({
  extracts,
  asking,
}: {
  extracts: PdfPageExtracts;
  asking: PdfExtractAsking;
}) {
  const asName = useId();
  const reasonId = useId();
  const [as, setAs] = useState<PdfExtractAs>('one');
  const [deleteAfter, setDeleteAfter] = useState(false);
  const { busy } = extracts;

  return (
    <OfficeDialog
      open
      onClose={extracts.cancel}
      title={PdfPageExtractsCopy.title(asking.indexes.length, asking.indexes[0]!)}
      primary={{
        label: busy ? PdfPageExtractsCopy.busy : PdfPageExtractsCopy.action,
        onPress: () => void extracts.extract(as, deleteAfter),
        disabled: busy,
      }}
    >
      <fieldset className="grid gap-1" data-pdf-extract-as="" disabled={busy}>
        <legend className="mb-1 text-body">{PdfPageExtractsCopy.extractAs}</legend>
        {AS.map((option) => (
          <label key={option} className={PAGES_OPTION}>
            <input
              type="radio"
              name={asName}
              value={option}
              className={PAGES_RADIO}
              checked={as === option}
              onChange={() => setAs(option)}
            />
            {PdfPageExtractsCopy[option]}
          </label>
        ))}
      </fieldset>
      {asking.deletable ? (
        <>
          <label className={`${PAGES_OPTION} mt-3 has-disabled:opacity-40`}>
            <input
              type="checkbox"
              className={PAGES_RADIO}
              checked={deleteAfter && !asking.all}
              disabled={asking.all || busy}
              aria-describedby={asking.all ? reasonId : undefined}
              onChange={(event) => setDeleteAfter(event.target.checked)}
            />
            {PdfPageExtractsCopy.deleteAfter}
          </label>
          {asking.all ? (
            <p id={reasonId} className="text-supporting text-(--office-muted)">
              {PdfPageExtractsCopy.lastPage}
            </p>
          ) : null}
        </>
      ) : null}
    </OfficeDialog>
  );
}
