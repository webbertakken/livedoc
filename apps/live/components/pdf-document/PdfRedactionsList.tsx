'use client';

// The Redactions list at the head of the comments panel (docs/specs/035-pdf-documents/redaction-and-protection.md "A
// redaction mark"): shown while the document has a redaction mark, "Redactions" and how many, folded until opened; a
// row per mark in page order, its page and the text it will remove; a press goes to the mark.
import { useMemo } from 'react';
import { ChevronDownIcon } from '@livedoc/ui';
import type { Mark, PageInfo } from '@livedoc/pdf-documents';
import {
  redactionRowLabel,
  redactionRows,
  type RedactionRow,
} from '@/lib/pdf-document/pdf-redaction-rows';

export function PdfRedactionsList({
  marks,
  pages,
  onGo,
}: {
  /** Every mark on the document, by id. */
  marks: ReadonlyMap<string, Mark>;
  pages: readonly PageInfo[];
  /** A row pressed: its mark gone to. */
  onGo: (row: RedactionRow) => void;
}) {
  const rows = useMemo(() => redactionRows(marks, pages), [marks, pages]);
  if (rows.length === 0) return null;
  return (
    <details data-pdf-redactions="" className="group border-b border-(--office-line) px-2 pb-1">
      <summary className="flex list-none [&::-webkit-details-marker]:hidden min-h-row cursor-pointer items-center gap-2 rounded-control px-1 text-body outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus) pointer-coarse:min-h-11">
        Redactions
        <span className="text-supporting text-(--office-muted)">{rows.length}</span>
        <ChevronDownIcon
          aria-hidden="true"
          className="ml-auto shrink-0 text-(--office-icon) transition-transform group-open:rotate-180 motion-reduce:transition-none"
        />
      </summary>
      <ul aria-label="Redactions" className="flex flex-col py-1">
        {rows.map((row) => (
          <li key={row.id}>
            <button
              type="button"
              data-pdf-redaction-row={row.id}
              aria-label={redactionRowLabel(row)}
              onClick={() => onGo(row)}
              className="flex min-h-row w-full flex-col items-start rounded-control px-2 py-1 text-left outline-none hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus) pointer-coarse:min-h-11"
            >
              <span className="text-supporting text-(--office-muted)">Page {row.page}</span>
              <span className="text-body break-words">
                {row.text ? `‘${row.text}’` : 'An area'}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}
