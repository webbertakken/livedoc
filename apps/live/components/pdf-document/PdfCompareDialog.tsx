'use client';

// Tools > Compare's dialog (docs/specs/035-pdf-documents/document-tools.md "Choosing what to compare"): "Compare this
// PDF with" and A PDF file…, or a PDF dropped on it; then "Comparing…" while both are read and compared, a protected
// one's password asked in its row, and what stopped the last try said as an alert: two too different to match page by
// page offer Compare text only beside it. Cancel stops it.
import { useState, type DragEvent } from 'react';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import { PDF_COMPARE_COPY } from '@/lib/pdf-document/pdf-compare';
import type { PdfComparing } from '@/lib/pdf-document/usePdfCompare';
import { PdfCombineDocumentChooser } from './PdfCombineDocumentChooser';
import { COMBINE_WORD_BUTTON } from './PdfCombineFilesDialogs';
import { PdfFileLockRow } from './PdfFileLockRow';
import { PAGES_OPTION, PAGES_RADIO } from './PdfPagesChoice';

const ACCEPT = 'application/pdf,.pdf';

export function PdfCompareDialog({ comparing }: { comparing: PdfComparing }) {
  const [over, setOver] = useState(false);
  const { asking } = comparing;
  if (!asking) return null;
  if (comparing.choosingDocument && asking.step === 'choosing')
    return (
      <OfficeDialog open wide onClose={comparing.cancel} title={PDF_COMPARE_COPY.documentTitle}>
        <PdfCombineDocumentChooser
          combines={comparing.documents}
          nothing={PDF_COMPARE_COPY.nothingToCompare}
          onBack={() => comparing.chooseDocument(false)}
          onJoined={() => {}}
        />
      </OfficeDialog>
    );
  const choosing = asking.step === 'choosing';
  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setOver(false);
    if (choosing) comparing.chooseFile([...event.dataTransfer.files]);
  };
  return (
    <OfficeDialog
      helpArticle="pdfTools"
      open
      onClose={comparing.cancel}
      title={PDF_COMPARE_COPY.title}
    >
      <div
        data-pdf-compare-drop=""
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
        className={`grid gap-3 rounded-control ${over ? 'bg-(--office-pressed)' : ''}`}
      >
        <p className="text-body">{PDF_COMPARE_COPY.with}</p>
        <div className="flex flex-wrap items-center gap-2">
          {comparing.choosingDocument === null ? null : (
            <button
              type="button"
              disabled={!choosing}
              onClick={() => comparing.chooseDocument(true)}
              className={COMBINE_WORD_BUTTON}
            >
              {PDF_COMPARE_COPY.document}
            </button>
          )}
          <label className={COMBINE_WORD_BUTTON} aria-disabled={choosing ? undefined : true}>
            {PDF_COMPARE_COPY.file}
            <input
              type="file"
              accept={ACCEPT}
              disabled={!choosing}
              className="sr-only"
              data-pdf-compare-file=""
              onChange={(event) => {
                const files = [...(event.target.files ?? [])];
                event.target.value = '';
                comparing.chooseFile(files);
              }}
            />
          </label>
        </div>
        <fieldset className="grid gap-1" disabled={!choosing}>
          <legend className="text-supporting text-(--office-muted)">
            {PDF_COMPARE_COPY.options}
          </legend>
          <label className={PAGES_OPTION}>
            <input
              type="checkbox"
              className={PAGES_RADIO}
              disabled={comparing.options.textOnly}
              checked={comparing.options.ignoreMarks}
              onChange={(event) =>
                comparing.setOptions({ ...comparing.options, ignoreMarks: event.target.checked })
              }
            />
            {PDF_COMPARE_COPY.ignoreMarks}
          </label>
          <label className={PAGES_OPTION}>
            <input
              type="checkbox"
              className={PAGES_RADIO}
              checked={comparing.options.ignoreHeaders}
              onChange={(event) =>
                comparing.setOptions({ ...comparing.options, ignoreHeaders: event.target.checked })
              }
            />
            {PDF_COMPARE_COPY.ignoreHeaders}
          </label>
          <label className={PAGES_OPTION}>
            <input
              type="checkbox"
              className={PAGES_RADIO}
              checked={comparing.options.textOnly}
              onChange={(event) =>
                comparing.setOptions({ ...comparing.options, textOnly: event.target.checked })
              }
            />
            {PDF_COMPARE_COPY.textOnly}
          </label>
        </fieldset>
        {asking.step === 'comparing' ? (
          <p role="status" className="text-supporting text-(--office-muted)">
            {PDF_COMPARE_COPY.comparing}
          </p>
        ) : null}
        {asking.step === 'password' ? (
          <PdfFileLockRow
            key={`${asking.side}:${asking.name}`}
            file={{ name: asking.name }}
            lock={{ asks: 'open', wrong: asking.wrong }}
            busy={false}
            asks={{ open: PDF_COMPARE_COPY.locked, permissions: PDF_COMPARE_COPY.locked }}
            onUnlock={comparing.unlock}
          />
        ) : null}
        {asking.step === 'choosing' && asking.problem ? (
          <p role="alert" className="text-supporting text-(--office-error)">
            {asking.problem}
          </p>
        ) : null}
        {asking.step === 'choosing' && asking.offersTextOnly ? (
          <div>
            <button
              type="button"
              data-pdf-compare-text-only=""
              onClick={comparing.compareTextOnly}
              className={COMBINE_WORD_BUTTON}
            >
              {PDF_COMPARE_COPY.textOnly}
            </button>
          </div>
        ) : null}
      </div>
    </OfficeDialog>
  );
}
