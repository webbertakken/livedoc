'use client';

// The drawn signatures in the Signatures panel (docs/specs/035-pdf-documents/signing.md "The signatures panel"):
// under their own heading after the certificate signatures, each in words by who drew it and on which page, a button
// that goes to its page; then, once, the line that a drawn signature proves nothing by itself.
import { useMemo, useSyncExternalStore } from 'react';
import type { PageInfo } from '@livedoc/pdf-documents';
import type { PdfMarksStore } from '@/lib/pdf-document/pdf-marks-store';
import { drawnSignaturesOf, PDF_SIGNATURES_COPY } from '@/lib/pdf-document/pdf-signatures';

const ROW =
  'touch-target relative w-full rounded-control px-2 py-2 text-left text-body text-(--office-ink) outline-none hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus)';

export function PdfDrawnSignaturesList({
  marks,
  pages,
  onGoTo,
}: {
  marks: PdfMarksStore;
  pages: readonly PageInfo[];
  onGoTo: (index: number) => void;
}) {
  const byPage = useSyncExternalStore(marks.subscribe, marks.get, marks.get);
  const rows = useMemo(() => drawnSignaturesOf(byPage, pages), [byPage, pages]);
  if (rows.length === 0) return null;
  return (
    <section aria-label={PDF_SIGNATURES_COPY.drawn} className="flex flex-col gap-1 py-2">
      <h3 className="px-2 text-supporting font-medium text-(--office-muted)">
        {PDF_SIGNATURES_COPY.drawn}
      </h3>
      <ul className="flex flex-col">
        {rows.map(({ mark, page, words }) => (
          <li key={mark.id} data-pdf-drawn-signature={mark.id}>
            <button type="button" className={ROW} onClick={() => onGoTo(page - 1)}>
              {words}
            </button>
          </li>
        ))}
      </ul>
      <p className="px-2 text-supporting text-(--office-muted)">
        {PDF_SIGNATURES_COPY.provesNothing}
      </p>
    </section>
  );
}
