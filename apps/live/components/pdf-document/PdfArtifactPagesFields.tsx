'use client';

// The pages a header and footer set or a watermark goes on (docs/specs/035-pdf-documents/document-tools.md "A set"):
// all, or a range from one page number to another; of those all, the odd or the even; and Not on the first page.
import { useId } from 'react';
import { OfficeDialogSelect } from '@/components/office/OfficeDialogFields';
import { PANEL_CHECK, PANEL_CHECK_ROW } from '@/components/text-document/TextDocumentPanelFields';
import {
  PdfHeaderFooterCopy,
  type PdfArtifactPagesForm,
  type PdfHeaderParity,
} from '@/lib/pdf-document/pdf-header-footer';
import { PAGES_OPTION, PAGES_RADIO } from './PdfPagesChoice';

const FIELD =
  'block h-field w-20 rounded-control border border-(--office-line) bg-transparent px-2 text-body text-(--office-ink) tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus) disabled:opacity-40 pointer-coarse:h-11 pointer-coarse:text-base';
const LEGEND = 'mb-2 text-body font-medium';
const PARITIES: readonly PdfHeaderParity[] = ['all', 'odd', 'even'];

export function PdfArtifactPagesFields({
  form,
  onChange,
}: {
  form: PdfArtifactPagesForm;
  onChange: (patch: Partial<PdfArtifactPagesForm>) => void;
}) {
  const id = useId();
  const set = onChange;
  return (
    <fieldset>
      <legend className={LEGEND}>{PdfHeaderFooterCopy.pages}</legend>
      <div className="flex flex-col gap-1">
        <label className={PAGES_OPTION}>
          <input
            type="radio"
            name={`${id}-pages`}
            className={PAGES_RADIO}
            checked={form.pages === 'all'}
            onChange={() => set({ pages: 'all' })}
          />
          {PdfHeaderFooterCopy.allPages}
        </label>
        <div className={PAGES_OPTION}>
          <input
            id={`${id}-range`}
            type="radio"
            name={`${id}-pages`}
            className={PAGES_RADIO}
            checked={form.pages === 'range'}
            onChange={() => set({ pages: 'range' })}
          />
          <label htmlFor={`${id}-range`}>{PdfHeaderFooterCopy.range}</label>
          <input
            aria-label={`${PdfHeaderFooterCopy.range}, from`}
            className={FIELD}
            inputMode="numeric"
            value={form.from}
            onChange={(event) => set({ pages: 'range', from: event.target.value })}
          />
          <span aria-hidden="true">{PdfHeaderFooterCopy.rangeTo}</span>
          <input
            aria-label={`${PdfHeaderFooterCopy.range}, ${PdfHeaderFooterCopy.rangeTo}`}
            className={FIELD}
            inputMode="numeric"
            value={form.to}
            onChange={(event) => set({ pages: 'range', to: event.target.value })}
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <OfficeDialogSelect<PdfHeaderParity>
            label={PdfHeaderFooterCopy.parityLabel}
            value={form.parity}
            options={PARITIES}
            labelOf={(parity) => PdfHeaderFooterCopy.parity[parity]}
            onChange={(parity) => set({ parity })}
          />
          <label className={PANEL_CHECK_ROW}>
            <input
              type="checkbox"
              className={PANEL_CHECK}
              checked={form.notFirst}
              onChange={(event) => set({ notFirst: event.target.checked })}
            />
            {PdfHeaderFooterCopy.notFirst}
          </label>
        </div>
      </div>
    </fieldset>
  );
}
