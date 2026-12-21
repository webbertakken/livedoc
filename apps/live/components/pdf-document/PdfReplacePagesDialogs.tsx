'use client';

// Replacing pages' dialogs (docs/specs/035-pdf-documents/organising-pages.md "Deleting, extracting and replacing":
// Replace, "Errors"): Replace pages, With Pages of a PDF or A picture; a PDF chosen or dropped, its row once read, a
// protected one asking its password, and From page with what it does; or a LiveDoc document chosen from the person's
// own, listed in the dialog with Back, and written as PDF; or a picture chosen or dropped, its row once
// read, a large one with Scale down; Replace, dimmed until what it takes is ready, reading "Replacing…" while it is
// kept. On a signed file Editing's question first; and a polite status saying what was replaced.
import { useEffect, useId, useRef, useState, type DragEvent } from 'react';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import { PdfInsertFromPdfCopy } from '@/lib/pdf-document/pdf-insert-from-pdf';
import { PAGE_PICTURE_ACCEPT } from '@/lib/pdf-document/pdf-page-picture';
import { PdfPageReplaceCopy, replaceFromPage } from '@/lib/pdf-document/pdf-page-replace';
import type { PdfPageReplace, ReplaceWith } from '@/lib/pdf-document/usePdfPageReplace';
import { COMBINE_FIELD, COMBINE_WORD_BUTTON } from './PdfCombineFilesDialogs';
import { PdfCombineDocumentChooser } from './PdfCombineDocumentChooser';
import { PdfEditAnywayDialog } from './PdfEditAnywayDialog';
import { PdfFileLockRow } from './PdfFileLockRow';
import { PAGES_OPTION, PAGES_RADIO } from './PdfPagesChoice';

const PDF_ACCEPT = 'application/pdf,.pdf';

const CHOICES: readonly ReplaceWith[] = ['pdf', 'picture'];

export function PdfReplacePagesDialogs({ replace }: { replace: PdfPageReplace }) {
  return (
    <>
      {replace.asking ? <ReplacePagesDialog replace={replace} pages={replace.asking} /> : null}
      <PdfEditAnywayDialog
        sentence={replace.invalidating}
        onEditAnyway={replace.editAnyway}
        onCancel={replace.cancel}
      />
      <p aria-live="polite" aria-atomic="true" className="sr-only" data-pdf-pages-replaced-said="">
        {replace.said}
      </p>
    </>
  );
}

function ReplacePagesDialog({
  replace,
  pages,
}: {
  replace: PdfPageReplace;
  pages: readonly number[];
}) {
  const withName = useId();
  const fromId = useId();
  const problemId = useId();
  const takesId = useId();
  const [over, setOver] = useState(false);
  const { file, picture, reading, busy, documentSource } = replace;
  const fromPdf = replace.with === 'pdf';
  const fromDocument = file?.document !== undefined;
  const choosingDocument = documentSource?.choosingDocument ?? false;
  // Back from the documents, or one chosen: focus comes back to Choose a LiveDoc document….
  const documentButton = useRef<HTMLButtonElement>(null);
  const wasChoosing = useRef(false);
  useEffect(() => {
    if (wasChoosing.current && !choosingDocument) documentButton.current?.focus();
    wasChoosing.current = choosingDocument;
  }, [choosingDocument]);
  const from =
    file && file.pages !== null
      ? replaceFromPage(replace.fromPage, { name: file.name, pages: file.pages }, pages.length)
      : null;
  const ready = fromPdf ? from?.ok === true : picture?.kept !== undefined;
  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setOver(false);
    if (busy || reading) return;
    const files = [...event.dataTransfer.files];
    void (fromPdf ? replace.choosePdf(files) : replace.choosePicture(files));
  };
  const title = PdfPageReplaceCopy.title(pages.length, pages[0]!);
  if (documentSource && choosingDocument)
    return (
      <OfficeDialog open wide onClose={replace.cancel} title={title}>
        <PdfCombineDocumentChooser
          combines={documentSource}
          nothing={PdfPageReplaceCopy.nothingToUse}
          onBack={() => documentSource.listDocuments(false)}
          onJoined={() => {}}
        />
      </OfficeDialog>
    );
  return (
    <OfficeDialog
      open
      onClose={replace.cancel}
      title={title}
      primary={{
        label: busy ? PdfPageReplaceCopy.busy : PdfPageReplaceCopy.action,
        onPress: () => void replace.replace(),
        disabled: busy || reading || !ready,
      }}
    >
      <fieldset className="grid gap-1" data-pdf-replace-with="">
        <legend className="mb-1 text-body">{PdfPageReplaceCopy.with}</legend>
        {CHOICES.map((choice) => (
          <label key={choice} className={PAGES_OPTION}>
            <input
              type="radio"
              name={withName}
              value={choice}
              className={PAGES_RADIO}
              checked={replace.with === choice}
              disabled={busy || reading}
              onChange={() => replace.setWith(choice)}
            />
            {choice === 'pdf' ? PdfPageReplaceCopy.pdf : PdfPageReplaceCopy.picture}
          </label>
        ))}
      </fieldset>
      <div
        data-pdf-replace-drop=""
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
        className={`mt-3 grid gap-3 rounded-control ${over ? 'bg-(--office-pressed)' : ''}`}
      >
        <div className="flex flex-wrap items-center gap-2">
          <label className={COMBINE_WORD_BUTTON}>
            {reading
              ? PdfInsertFromPdfCopy.reading
              : fromPdf
                ? file && !fromDocument
                  ? PdfInsertFromPdfCopy.chooseAnother
                  : PdfInsertFromPdfCopy.choose
                : picture
                  ? PdfPageReplaceCopy.chooseAnotherPicture
                  : PdfPageReplaceCopy.choosePicture}
            <input
              type="file"
              accept={fromPdf ? PDF_ACCEPT : PAGE_PICTURE_ACCEPT}
              disabled={busy || reading}
              className="sr-only"
              data-pdf-replace-file={replace.with}
              onChange={(event) => {
                const files = [...(event.target.files ?? [])];
                event.target.value = '';
                void (fromPdf ? replace.choosePdf(files) : replace.choosePicture(files));
              }}
            />
          </label>
          {fromPdf && documentSource ? (
            <button
              ref={documentButton}
              type="button"
              // Dimmed, never disabled, while a document is read: focus stays on it as it is written.
              aria-disabled={busy || reading}
              onClick={() => {
                if (!busy && !reading) documentSource.listDocuments(true);
              }}
              className={`${COMBINE_WORD_BUTTON} aria-disabled:opacity-40`}
              data-pdf-replace-document=""
            >
              {reading
                ? PdfInsertFromPdfCopy.reading
                : fromDocument
                  ? PdfInsertFromPdfCopy.chooseDocument
                  : PdfPageReplaceCopy.chooseDocument}
            </button>
          ) : null}
          {(fromPdf ? file : picture) ? null : (
            <span className="text-supporting text-(--office-muted)">
              {fromPdf ? PdfInsertFromPdfCopy.drop : PdfPageReplaceCopy.dropPicture}
            </span>
          )}
        </div>
        {fromPdf && file ? (
          <div className="grid gap-2" data-pdf-replace-row="">
            <p className="text-body">
              {file.pages === null ? file.name : PdfInsertFromPdfCopy.file(file.name, file.pages)}
            </p>
            {file.lock ? (
              <PdfFileLockRow
                key={`${file.name}:${file.bytes.byteLength}`}
                file={file}
                lock={file.lock}
                busy={busy}
                asks={{ open: PdfPageReplaceCopy.locked, permissions: PdfPageReplaceCopy.limited }}
                onUnlock={(password) => void replace.unlock(password)}
              />
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor={fromId} className="text-supporting text-(--office-muted)">
                  {PdfPageReplaceCopy.fromPage}
                </label>
                <input
                  id={fromId}
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  value={replace.fromPage}
                  disabled={busy}
                  aria-invalid={from && !from.ok ? true : undefined}
                  aria-describedby={from && !from.ok ? problemId : takesId}
                  onChange={(event) => replace.setFromPage(event.target.value)}
                  className={`${COMBINE_FIELD} w-20`}
                  data-pdf-replace-from=""
                />
                {from && !from.ok ? (
                  <p
                    id={problemId}
                    role="alert"
                    className="w-full text-supporting text-(--office-error)"
                  >
                    {from.problem}
                  </p>
                ) : from?.ok ? (
                  <p
                    id={takesId}
                    aria-live="polite"
                    className="w-full text-supporting text-(--office-muted)"
                  >
                    {PdfPageReplaceCopy.takes(pages, file.name, from.from)}
                  </p>
                ) : null}
              </div>
            )}
          </div>
        ) : null}
        {!fromPdf && picture ? (
          <div className="grid gap-2" data-pdf-replace-picture="">
            <p className="text-body">
              {picture.kept
                ? PdfPageReplaceCopy.pictureRow(
                    picture.name,
                    picture.kept.picture.width,
                    picture.kept.picture.height,
                  )
                : picture.name}
            </p>
            {picture.larger ? (
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-supporting text-(--office-muted)">
                  {PdfPageReplaceCopy.pictureLarger}
                </p>
                <button
                  type="button"
                  disabled={busy || reading}
                  onClick={() => void replace.scaleDown()}
                  className={COMBINE_WORD_BUTTON}
                >
                  {PdfPageReplaceCopy.scaleDown}
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>
      {replace.problem ? (
        <p role="alert" className="mt-2 text-body text-(--office-error)">
          {replace.problem}
        </p>
      ) : null}
    </OfficeDialog>
  );
}
