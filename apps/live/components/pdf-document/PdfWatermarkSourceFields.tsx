'use client';

// A picture or page watermark's file, page and scale (docs/specs/035-pdf-documents/document-tools.md "A watermark"):
// Choose a picture… or Choose a PDF…, the file's name once kept; a picture too large asks to be scaled down; a
// protected PDF asks its password in its row, as Insert pages from a PDF does; the PDF's Page; and Scale with Relative
// to the page. A problem reading or keeping the file is an alert under it.
import { useId } from 'react';
import { PANEL_CHECK, PANEL_CHECK_ROW } from '@/components/text-document/TextDocumentPanelFields';
import { PdfInsertFromPdfCopy } from '@/lib/pdf-document/pdf-insert-from-pdf';
import { PAGE_PICTURE_ACCEPT } from '@/lib/pdf-document/pdf-page-picture';
import { PdfPageReplaceCopy } from '@/lib/pdf-document/pdf-page-replace';
import { PdfWatermarkCopy, type PdfSheetSourceForm } from '@/lib/pdf-document/pdf-watermark';
import type { PdfWatermarkSourcePicker } from '@/lib/pdf-document/usePdfWatermarkSource';
import { COMBINE_FIELD, COMBINE_WORD_BUTTON } from './PdfCombineFilesDialogs';
import { PdfFileLockRow } from './PdfFileLockRow';

const PDF_ACCEPT = 'application/pdf,.pdf';
const LABEL = 'flex items-center gap-2 text-body text-(--office-muted)';

export function PdfWatermarkSourceFields({
  form,
  picker,
  onChange,
}: {
  form: PdfSheetSourceForm;
  picker: PdfWatermarkSourcePicker;
  onChange: (patch: Partial<Omit<PdfSheetSourceForm, 'source'>>) => void;
}) {
  const id = useId();
  const page = form.source === 'page';
  const chosen = page ? form.file : form.picture;
  const { reading, locked } = picker;
  return (
    <div className="grid gap-3" data-pdf-watermark-source={form.source}>
      <div className="flex flex-wrap items-center gap-2">
        <label className={COMBINE_WORD_BUTTON}>
          {reading
            ? PdfInsertFromPdfCopy.reading
            : page
              ? chosen
                ? PdfInsertFromPdfCopy.chooseAnother
                : PdfInsertFromPdfCopy.choose
              : chosen
                ? PdfPageReplaceCopy.chooseAnotherPicture
                : PdfPageReplaceCopy.choosePicture}
          <input
            type="file"
            accept={page ? PDF_ACCEPT : PAGE_PICTURE_ACCEPT}
            disabled={reading}
            className="sr-only"
            data-pdf-watermark-file={form.source}
            onChange={(event) => {
              const files = [...(event.target.files ?? [])];
              event.target.value = '';
              void (page ? picker.choosePdf(files) : picker.choosePicture(files));
            }}
          />
        </label>
        {chosen ? (
          <span className="text-body" data-pdf-watermark-chosen="">
            {chosen.name}
          </span>
        ) : null}
      </div>
      {page && locked?.lock ? (
        <PdfFileLockRow
          key={`${locked.name}:${locked.bytes.byteLength}`}
          file={locked}
          lock={locked.lock}
          busy={reading}
          asks={{ open: PdfPageReplaceCopy.locked, permissions: PdfPageReplaceCopy.limited }}
          onUnlock={(password) => void picker.unlock(password)}
        />
      ) : null}
      {!page && picker.larger ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-supporting text-(--office-muted)">
            {PdfPageReplaceCopy.pictureLarger}
          </p>
          <button
            type="button"
            disabled={reading}
            onClick={() => void picker.scaleDown()}
            className={COMBINE_WORD_BUTTON}
          >
            {PdfPageReplaceCopy.scaleDown}
          </button>
        </div>
      ) : null}
      {picker.problem ? (
        <p role="alert" className="text-body text-(--office-error)">
          {picker.problem}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        {page && form.file ? (
          <span className={LABEL}>
            <label htmlFor={`${id}-page`}>{PdfWatermarkCopy.page}</label>
            <input
              id={`${id}-page`}
              className={`${COMBINE_FIELD} w-20`}
              inputMode="numeric"
              autoComplete="off"
              value={form.page}
              onChange={(event) => onChange({ page: event.target.value })}
            />
            {form.file.pages > 0 ? (
              <span aria-hidden="true">{PdfWatermarkCopy.ofPages(form.file.pages)}</span>
            ) : null}
          </span>
        ) : null}
        <label className={LABEL}>
          {PdfWatermarkCopy.scale}
          <input
            className={`${COMBINE_FIELD} w-20`}
            inputMode="numeric"
            autoComplete="off"
            value={form.scale}
            onChange={(event) => onChange({ scale: event.target.value })}
          />
          <span aria-hidden="true">%</span>
        </label>
        <label className={PANEL_CHECK_ROW}>
          <input
            type="checkbox"
            className={PANEL_CHECK}
            checked={form.relative}
            onChange={(event) => onChange({ relative: event.target.checked })}
          />
          {PdfWatermarkCopy.relative}
        </label>
      </div>
    </div>
  );
}
