'use client';

// The header and footer dialog's fields (docs/specs/035-pdf-documents/document-tools.md "The dialog"): the boxes
// (PdfHeaderFooterBoxes.tsx); Page number's Style and Start at; Font, Size, Colour and Underline; the margins in
// millimetres; and the pages.
import { useId } from 'react';
import { HEADER_NUMBER_STYLES, type HeaderNumberStyle } from '@livedoc/pdf-documents';
import { OfficeDialogSelect } from '@/components/office/OfficeDialogFields';
import { OfficeDialogColourField } from '@/components/office/OfficeDialogColourField';
import { PANEL_CHECK, PANEL_CHECK_ROW } from '@/components/text-document/TextDocumentPanelFields';
import { PDF_DEFAULT_FONT_CHOICES } from '@/lib/pdf-document/pdf-default-font';
import {
  PdfHeaderFooterCopy,
  type PdfHeaderFooterForm,
  type PdfHeaderParity,
} from '@/lib/pdf-document/pdf-header-footer';
import { PdfHeaderFooterBoxes } from './PdfHeaderFooterBoxes';
import { PAGES_OPTION, PAGES_RADIO } from './PdfPagesChoice';

const FIELD =
  'block h-field w-20 rounded-control border border-(--office-line) bg-transparent px-2 text-body text-(--office-ink) tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus) disabled:opacity-40 pointer-coarse:h-11 pointer-coarse:text-base';
const CONTROL =
  'h-field rounded-control border border-(--office-line) bg-transparent px-2 text-body outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus)';
const LEGEND = 'mb-2 text-body font-medium';
const SIDES = ['top', 'bottom', 'left', 'right'] as const;
const PARITIES: readonly PdfHeaderParity[] = ['all', 'odd', 'even'];

export function PdfHeaderFooterFields({
  form,
  date,
  numbered = false,
  onChange,
}: {
  // Opened by Page numbers: the caret starts after the footer's page number.
  numbered?: boolean;
  form: PdfHeaderFooterForm;
  // The set's own date, `yyyy-mm-dd`, which each date format is shown as.
  date: string;
  onChange: (form: PdfHeaderFooterForm) => void;
}) {
  const id = useId();
  const set = (patch: Partial<PdfHeaderFooterForm>) => onChange({ ...form, ...patch });
  return (
    <div className="flex flex-col gap-4" data-pdf-header-fields="">
      <PdfHeaderFooterBoxes form={form} date={date} numbered={numbered} onChange={onChange} />
      <fieldset className="flex flex-wrap items-center gap-3">
        <legend className={LEGEND}>{PdfHeaderFooterCopy.pageNumber}</legend>
        <OfficeDialogSelect<HeaderNumberStyle>
          label={PdfHeaderFooterCopy.style}
          value={form.numberStyle}
          options={HEADER_NUMBER_STYLES}
          labelOf={(style) => PdfHeaderFooterCopy.styles[style]}
          onChange={(numberStyle) => set({ numberStyle })}
        />
        <label className="flex items-center gap-2 text-body text-(--office-muted)">
          {PdfHeaderFooterCopy.start}
          <input
            className={FIELD}
            inputMode="numeric"
            value={form.start}
            onChange={(event) => set({ start: event.target.value })}
          />
        </label>
      </fieldset>
      <div className="flex flex-wrap items-center gap-3">
        <OfficeDialogSelect
          label={PdfHeaderFooterCopy.font}
          value={form.font}
          options={PDF_DEFAULT_FONT_CHOICES}
          onChange={(font) => set({ font })}
        />
        <label className="flex items-center gap-2 text-body text-(--office-muted)">
          {PdfHeaderFooterCopy.size}
          <input
            className={FIELD}
            inputMode="decimal"
            value={form.size}
            onChange={(event) => set({ size: event.target.value })}
          />
        </label>
        <span className="flex items-center gap-2 text-body text-(--office-muted)">
          <span aria-hidden="true">{PdfHeaderFooterCopy.colour}</span>
          <OfficeDialogColourField
            label={PdfHeaderFooterCopy.colour}
            value={form.colour}
            className={CONTROL}
            onPick={(colour) => set({ colour: colour.toLowerCase() })}
          />
        </span>
        <label className={PANEL_CHECK_ROW}>
          <input
            type="checkbox"
            className={PANEL_CHECK}
            checked={form.underline}
            onChange={(event) => set({ underline: event.target.checked })}
          />
          {PdfHeaderFooterCopy.underline}
        </label>
      </div>
      <fieldset aria-describedby={`${id}-unit`}>
        <legend className={LEGEND}>{PdfHeaderFooterCopy.margins}</legend>
        <p id={`${id}-unit`} className="sr-only">
          {PdfHeaderFooterCopy.marginsUnit}
        </p>
        <div className="flex flex-wrap gap-3">
          {SIDES.map((side) => (
            <label key={side} className="flex items-center gap-2 text-body text-(--office-muted)">
              {PdfHeaderFooterCopy.sides[side]}
              <input
                className={FIELD}
                inputMode="decimal"
                value={form.margins[side]}
                aria-describedby={`${id}-unit`}
                onChange={(event) =>
                  set({ margins: { ...form.margins, [side]: event.target.value } })
                }
              />
              <span aria-hidden="true">mm</span>
            </label>
          ))}
        </div>
      </fieldset>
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
    </div>
  );
}
