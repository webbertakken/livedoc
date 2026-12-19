'use client';

// Insert pages from a PDF or a LiveDoc document (docs/specs/035-pdf-documents/organising-pages.md "Inserting",
// "Errors"): Choose a PDF…, or a PDF dropped on the dialog; or the person's documents, listed as Combine files lists
// them, a tab chosen written as PDF; once read, the file's row with its name and pages, a protected one asking its password;
// Pages, a range, empty for all; Where, as a blank page's; and Insert, dimmed until a file is read, reading
// "Inserting…" while the file is kept. What stops a file or an insert is an alert under the fields.
import { useId, useState, type DragEvent } from 'react';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import { insertFilePages, PdfInsertFromPdfCopy } from '@/lib/pdf-document/pdf-insert-from-pdf';
import type { BlankPagePlace } from '@/lib/pdf-document/pdf-page-insert';
import type { PdfInsertFromPdf } from '@/lib/pdf-document/usePdfInsertFromPdf';
import { PdfPageInsertsCopy } from '@/lib/pdf-document/usePdfPageInserts';
import { PdfCombineDocumentChooser } from './PdfCombineDocumentChooser';
import { PdfFileLockRow } from './PdfFileLockRow';
import { COMBINE_FIELD, COMBINE_WORD_BUTTON } from './PdfCombineFilesDialogs';
import { PAGES_OPTION, PAGES_RADIO } from './PdfPagesChoice';

const ACCEPT = 'application/pdf,.pdf';

const PLACES: readonly BlankPagePlace[] = ['after', 'before', 'start', 'end'];

export function PdfInsertFromPdfDialog({ fromPdf }: { fromPdf: PdfInsertFromPdf }) {
  if (!fromPdf.asking) return null;
  if (fromPdf.asking.from === 'document' && fromPdf.choosingDocument)
    return (
      <OfficeDialog open wide onClose={fromPdf.cancel} title={PdfInsertFromPdfCopy.documentTitle}>
        <PdfCombineDocumentChooser
          combines={fromPdf}
          nothing={PdfInsertFromPdfCopy.nothingToInsert}
          onBack={() => fromPdf.chooseDocument(false)}
          onJoined={() => {}}
        />
      </OfficeDialog>
    );
  return <InsertFromPdfDialog fromPdf={fromPdf} page={fromPdf.asking.page} />;
}

function InsertFromPdfDialog({ fromPdf, page }: { fromPdf: PdfInsertFromPdf; page: number }) {
  const whereName = useId();
  const rangeId = useId();
  const problemId = useId();
  const [where, setWhere] = useState<BlankPagePlace>('after');
  const [over, setOver] = useState(false);
  const { file, reading, busy } = fromPdf;
  const fromDocument = fromPdf.asking?.from === 'document';
  const chosen = file ? insertFilePages(file, fromPdf.range) : null;
  const rangeProblem = chosen && !chosen.ok ? chosen.problem : null;
  const labels = PdfPageInsertsCopy.places(page);
  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setOver(false);
    if (!busy && !reading && !fromDocument) void fromPdf.choose([...event.dataTransfer.files]);
  };
  const insert = () => void fromPdf.insert(where);
  return (
    <OfficeDialog
      open
      onClose={fromPdf.cancel}
      title={fromDocument ? PdfInsertFromPdfCopy.documentTitle : PdfInsertFromPdfCopy.title}
      primary={{
        label: busy ? PdfInsertFromPdfCopy.busy : PdfInsertFromPdfCopy.action,
        onPress: insert,
        disabled: busy || reading || !chosen?.ok,
      }}
    >
      <div
        data-pdf-insert-pdf-drop=""
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
        className={`grid gap-3 rounded-control ${over ? 'bg-(--office-pressed)' : ''}`}
      >
        <div className="flex flex-wrap items-center gap-2">
          {fromDocument ? (
            <button
              type="button"
              disabled={busy || reading}
              onClick={() => fromPdf.chooseDocument(true)}
              className={COMBINE_WORD_BUTTON}
            >
              {reading ? PdfInsertFromPdfCopy.reading : PdfInsertFromPdfCopy.chooseDocument}
            </button>
          ) : (
            <label className={COMBINE_WORD_BUTTON}>
              {reading
                ? PdfInsertFromPdfCopy.reading
                : file
                  ? PdfInsertFromPdfCopy.chooseAnother
                  : PdfInsertFromPdfCopy.choose}
              <input
                type="file"
                accept={ACCEPT}
                disabled={busy || reading}
                className="sr-only"
                data-pdf-insert-pdf-file=""
                onChange={(event) => {
                  const files = [...(event.target.files ?? [])];
                  event.target.value = '';
                  void fromPdf.choose(files);
                }}
              />
            </label>
          )}
          {file || fromDocument ? null : (
            <span className="text-supporting text-(--office-muted)">
              {PdfInsertFromPdfCopy.drop}
            </span>
          )}
        </div>
        {file ? (
          <div className="grid gap-2" data-pdf-insert-pdf-row="">
            <p className="text-body">
              {file.pages === null ? file.name : PdfInsertFromPdfCopy.file(file.name, file.pages)}
            </p>
            {file.lock ? (
              <PdfFileLockRow
                key={`${file.name}:${file.bytes.byteLength}`}
                file={file}
                lock={file.lock}
                busy={busy}
                asks={{
                  open: PdfInsertFromPdfCopy.locked,
                  permissions: PdfInsertFromPdfCopy.limited,
                }}
                onUnlock={(password) => void fromPdf.unlock(password)}
              />
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor={rangeId} className="text-supporting text-(--office-muted)">
                  {PdfInsertFromPdfCopy.rangeField}
                </label>
                <input
                  id={rangeId}
                  type="text"
                  autoComplete="off"
                  placeholder={PdfInsertFromPdfCopy.rangeAll}
                  value={fromPdf.range}
                  disabled={busy}
                  aria-invalid={rangeProblem ? true : undefined}
                  aria-describedby={rangeProblem ? problemId : undefined}
                  onChange={(event) => fromPdf.setRange(event.target.value)}
                  className={COMBINE_FIELD}
                  data-pdf-insert-pdf-range=""
                />
                {rangeProblem ? (
                  <p
                    id={problemId}
                    role="alert"
                    className="w-full text-supporting text-(--office-error)"
                  >
                    {rangeProblem}
                  </p>
                ) : null}
              </div>
            )}
          </div>
        ) : null}
      </div>
      <fieldset className="mt-3 grid gap-1" data-pdf-insert-pdf-where="">
        <legend className="mb-1 text-body">{PdfInsertFromPdfCopy.where}</legend>
        {PLACES.map((place) => (
          <label key={place} className={PAGES_OPTION}>
            <input
              type="radio"
              name={whereName}
              value={place}
              className={PAGES_RADIO}
              checked={where === place}
              disabled={busy}
              onChange={() => setWhere(place)}
            />
            {labels[place]}
          </label>
        ))}
      </fieldset>
      <label className={`${PAGES_OPTION} mt-2`}>
        <input
          type="checkbox"
          checked={fromPdf.includeBookmarks}
          disabled={busy}
          onChange={(event) => fromPdf.setIncludeBookmarks(event.target.checked)}
          className={PAGES_RADIO}
          data-pdf-insert-bookmarks=""
        />
        {PdfInsertFromPdfCopy.includeBookmarks}
      </label>
      {fromPdf.problem ? (
        <p role="alert" className="mt-2 text-body text-(--office-error)">
          {fromPdf.problem}
        </p>
      ) : null}
    </OfficeDialog>
  );
}
