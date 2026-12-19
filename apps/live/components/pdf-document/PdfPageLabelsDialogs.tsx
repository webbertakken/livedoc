'use client';

// Page labels' dialog (docs/specs/035-pdf-documents/organising-pages.md "Page labels", "Keyboard and accessibility",
// "Errors"): which pages, All pages or From and to; a style, a prefix and a start; a line of the labels the pages
// will take, read politely as it changes; Apply and Cancel, a refusal an alert under the fields; and a polite status
// saying what was labelled.
import { useId, useState } from 'react';
import {
  PAGE_LABEL_STYLES,
  PDF_PAGE_LABEL_MAX_PREFIX_CHARS,
  type PageLabelStyle,
} from '@livedoc/pdf-documents';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import { OfficeDialogSelect } from '@/components/office/OfficeDialogFields';
import {
  PdfPageLabelsCopy,
  pdfLabelsLine,
  type PdfLabelsFields,
} from '@/lib/pdf-document/pdf-page-labels-ask';
import type { PdfLabelsAsking, PdfPageLabels } from '@/lib/pdf-document/usePdfPageLabels';
import { PAGES_OPTION, PAGES_RADIO } from './PdfPagesChoice';

const FIELD =
  'block h-field rounded-control border border-(--office-line) bg-transparent px-2 text-body text-(--office-ink) outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus) disabled:opacity-40 pointer-coarse:h-11 pointer-coarse:text-base';
const NUMBER = `${FIELD} w-16 tabular-nums`;

export function PdfPageLabelsDialogs({ labels }: { labels: PdfPageLabels }) {
  return (
    <>
      {labels.asking ? <PageLabelsDialog labels={labels} asking={labels.asking} /> : null}
      <p aria-live="polite" aria-atomic="true" className="sr-only" data-pdf-pages-labelled-said="">
        {labels.said}
      </p>
    </>
  );
}

function PageLabelsDialog({ labels, asking }: { labels: PdfPageLabels; asking: PdfLabelsAsking }) {
  const scopeName = useId();
  const fieldId = useId();
  const problemId = useId();
  const [fields, setFields] = useState<PdfLabelsFields>(asking.fields);
  const [refused, setRefused] = useState<string | null>(null);
  const set = (change: Partial<PdfLabelsFields>) => {
    setFields((was) => ({ ...was, ...change }));
    setRefused(null);
  };
  const line = pdfLabelsLine(fields, asking.count);
  const invalid = refused ? { 'aria-invalid': true, 'aria-describedby': problemId } : {};

  return (
    <OfficeDialog
      open
      onClose={labels.cancel}
      title={PdfPageLabelsCopy.title}
      primary={{ label: PdfPageLabelsCopy.action, onPress: () => setRefused(labels.apply(fields)) }}
    >
      <fieldset className="grid gap-1" data-pdf-labels-pages="">
        <legend className="mb-1 text-body">{PdfPageLabelsCopy.pages}</legend>
        <label className={PAGES_OPTION}>
          <input
            type="radio"
            name={scopeName}
            className={PAGES_RADIO}
            checked={fields.all}
            onChange={() => set({ all: true })}
          />
          {PdfPageLabelsCopy.all}
        </label>
        <div className={PAGES_OPTION}>
          <label className="flex items-center gap-3">
            <input
              type="radio"
              name={scopeName}
              className={PAGES_RADIO}
              checked={!fields.all}
              onChange={() => set({ all: false })}
            />
            {PdfPageLabelsCopy.some}
          </label>
          <input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            aria-label={PdfPageLabelsCopy.fromPage}
            value={fields.from}
            disabled={fields.all}
            onChange={(event) => set({ from: event.target.value })}
            className={NUMBER}
            {...invalid}
          />
          <span className="text-(--office-muted)">{PdfPageLabelsCopy.to}</span>
          <input
            type="text"
            inputMode="numeric"
            autoComplete="off"
            aria-label={PdfPageLabelsCopy.toPage}
            value={fields.to}
            disabled={fields.all}
            onChange={(event) => set({ to: event.target.value })}
            className={NUMBER}
            {...invalid}
          />
        </div>
      </fieldset>
      <div className="mt-3 grid gap-3">
        <OfficeDialogSelect<PageLabelStyle>
          label={PdfPageLabelsCopy.style}
          value={fields.style}
          options={PAGE_LABEL_STYLES}
          labelOf={(style) => PdfPageLabelsCopy.styles[style]}
          onChange={(style) => set({ style })}
        />
        <div className="flex items-center gap-2 text-body text-(--office-muted)">
          <label htmlFor={`${fieldId}-prefix`}>{PdfPageLabelsCopy.prefix}</label>
          <input
            id={`${fieldId}-prefix`}
            type="text"
            autoComplete="off"
            maxLength={PDF_PAGE_LABEL_MAX_PREFIX_CHARS}
            value={fields.prefix}
            onChange={(event) => set({ prefix: event.target.value })}
            className={`${FIELD} w-40`}
          />
        </div>
        <div className="flex items-center gap-2 text-body text-(--office-muted)">
          <label htmlFor={`${fieldId}-start`}>{PdfPageLabelsCopy.startAt}</label>
          <input
            id={`${fieldId}-start`}
            type="text"
            inputMode="numeric"
            autoComplete="off"
            value={fields.start}
            onChange={(event) => set({ start: event.target.value })}
            className={NUMBER}
            {...invalid}
          />
        </div>
      </div>
      <p
        aria-live="polite"
        aria-atomic="true"
        className="mt-3 min-h-row text-supporting text-(--office-muted)"
        data-pdf-labels-line=""
      >
        {line}
      </p>
      {refused ? (
        <p id={problemId} role="alert" className="mt-2 text-body text-(--office-error)">
          {refused}
        </p>
      ) : null}
    </OfficeDialog>
  );
}
