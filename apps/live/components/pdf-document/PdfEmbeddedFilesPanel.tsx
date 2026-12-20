'use client';

// The left panel's embedded files (docs/specs/035-pdf-documents/reading-surface.md "Embedded files"; security.md
// "Embedded files"; document-tools.md "Changing embedded files"): the files the PDF carries, the live changes shown
// over them, listed by what each says of itself, as text. A file is read out only when a person saves or opens it,
// never past the limit; one whose name runs on a computer carries a warning line before Save; an embedded PDF opens as
// a new PDF document. In Editing an Editor adds files (Add file…, a drop), edits and deletes them.
import { useState, type DragEvent } from 'react';
import type { ShownEmbeddedFile } from '@livedoc/pdf-documents';
import { downloadBlob } from '@/lib/download-blob';
import { chooseFiles, chosenOf } from '@/lib/pdf-document/chosen-file';
import { UNNAMED_EMBEDDED_FILE } from '@/lib/pdf-document/open-embedded-pdf';
import { pdfSizeText } from '@/lib/pdf-document/pdf-pill';
import type { PdfEmbeddedFiles } from '@/lib/pdf-document/usePdfEmbeddedFiles';
import { track } from '@/lib/telemetry';
import { PdfEmbeddedFileDialog } from './PdfEmbeddedFileDialog';

export const EMBEDDED_COPY = {
  reading: 'Reading embedded files…',
  none: 'This PDF has no embedded files.',
  cut: 'This PDF holds more embedded files than LiveDoc lists (500).',
  failed: 'The embedded files couldn’t be read.',
  runs: 'This file can run on a computer. Save it only if you trust where this PDF came from.',
  tooLarge: 'This file is larger than 100 MB, the most LiveDoc reads out of a PDF.',
  unreadable: 'This file couldn’t be read out of the PDF.',
  add: 'Add file…',
  adding: 'Adding…',
} as const;

/** Whether a row offers Open: a name that ends in `.pdf`, or the type a PDF is. */
const looksLikePdf = ({ file }: ShownEmbeddedFile): boolean =>
  file.type === 'application/pdf' || /\.pdf$/i.test(file.name);

const BUTTON =
  'touch-target relative h-row rounded-full border border-(--office-line) px-3 text-body text-(--office-primary) outline-none hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus) disabled:opacity-40';

const nameOf = ({ file }: ShownEmbeddedFile) => file.name || UNNAMED_EMBEDDED_FILE;

export function PdfEmbeddedFilesPanel({
  files,
  onOpenPdf,
}: {
  files: PdfEmbeddedFiles;
  /** Makes an embedded PDF a new PDF document and opens it; answers what to say where it could not. */
  onOpenPdf: (file: { name: string; bytes: Uint8Array<ArrayBuffer> }) => Promise<string | null>;
}) {
  const { listing, readOut, changing, said: changeSaid } = files;
  // What is said on a row, by its id, and the row being read out.
  const [said, setSaid] = useState<ReadonlyMap<string, string>>(new Map());
  const [busy, setBusy] = useState<string | null>(null);
  const [editing, setEditing] = useState<ShownEmbeddedFile | null>(null);
  const [over, setOver] = useState(false);

  const add = changing?.add ?? null;
  const takesDrop = add !== null && !changing?.busy;
  const drop = {
    onDragOver: (event: DragEvent) => {
      if (!takesDrop || !event.dataTransfer.types.includes('Files')) return;
      event.preventDefault();
      setOver(true);
    },
    onDragLeave: () => setOver(false),
    onDrop: (event: DragEvent) => {
      setOver(false);
      if (!takesDrop || event.dataTransfer.files.length === 0) return;
      event.preventDefault();
      void add([...event.dataTransfer.files].map(chosenOf));
    },
  };

  const head = changing ? (
    <div className="flex flex-col gap-1 px-2 pt-2">
      {add ? (
        <button
          type="button"
          className={`${BUTTON} self-start`}
          disabled={changing.busy}
          data-pdf-embedded-add=""
          onClick={() => void chooseFiles(true).then(add)}
        >
          {changing.busy ? EMBEDDED_COPY.adding : EMBEDDED_COPY.add}
        </button>
      ) : null}
      <p role="status" aria-atomic="true" className="text-supporting empty:hidden">
        {changeSaid}
      </p>
    </div>
  ) : null;

  const body = (() => {
    if (listing.phase === 'reading')
      return (
        <p role="status" className="px-2 py-2 text-body text-(--office-muted)">
          {EMBEDDED_COPY.reading}
        </p>
      );
    if (listing.phase === 'failed')
      return (
        <p role="alert" className="px-2 py-2 text-body">
          {EMBEDDED_COPY.failed}
        </p>
      );
    const { shown, cut } = listing;
    if (shown.length === 0)
      return <p className="px-2 py-2 text-body text-(--office-muted)">{EMBEDDED_COPY.none}</p>;

    const say = (id: string, words: string | null) =>
      setSaid((before) => {
        const next = new Map(before);
        if (words === null) next.delete(id);
        else next.set(id, words);
        return next;
      });

    // Reads a file out, then hands its bytes on; a refusal is said on its row.
    const readThen = async (
      file: ShownEmbeddedFile,
      then: (bytes: Uint8Array<ArrayBuffer>) => Promise<void>,
    ) => {
      setBusy(file.id);
      say(file.id, null);
      try {
        const out = await readOut(file);
        if (!out.ok)
          return say(
            file.id,
            out.refusal === 'too_large' ? EMBEDDED_COPY.tooLarge : EMBEDDED_COPY.unreadable,
          );
        await then(out.bytes);
      } finally {
        setBusy(null);
      }
    };

    const save = (file: ShownEmbeddedFile) =>
      readThen(file, async (bytes) => {
        downloadBlob(
          new Blob([bytes], { type: file.file.type || 'application/octet-stream' }),
          nameOf(file),
        );
        track('Pdf', 'Exported', 'EmbeddedFile');
      });

    const open = (file: ShownEmbeddedFile) =>
      readThen(file, async (bytes) =>
        say(file.id, await onOpenPdf({ name: file.file.name, bytes })),
      );

    return (
      <>
        <ul aria-label="Embedded files" className="flex flex-col gap-1 py-1">
          {shown.map((file) => (
            <li
              key={file.id}
              data-pdf-embedded-file={file.id}
              className="flex flex-col gap-1 rounded-control px-2 py-2 hover:bg-(--office-hover)"
            >
              <span className="text-body break-all">{nameOf(file)}</span>
              <span className="text-supporting text-(--office-muted)">
                {[
                  file.file.size === null ? null : pdfSizeText(file.file.size),
                  file.file.type || null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </span>
              {file.file.description ? (
                <span className="text-supporting">{file.file.description}</span>
              ) : null}
              {file.file.runs ? (
                <span data-pdf-embedded-runs className="text-supporting text-(--office-ink)">
                  {EMBEDDED_COPY.runs}
                </span>
              ) : null}
              <span className="mt-1 flex flex-wrap gap-2">
                <button
                  type="button"
                  className={BUTTON}
                  disabled={busy !== null}
                  aria-label={`Save ${nameOf(file)}`}
                  onClick={() => void save(file)}
                >
                  Save
                </button>
                {looksLikePdf(file) ? (
                  <button
                    type="button"
                    className={BUTTON}
                    disabled={busy !== null}
                    aria-label={`Open ${nameOf(file)}`}
                    onClick={() => void open(file)}
                  >
                    Open
                  </button>
                ) : null}
                {changing ? (
                  <>
                    <button
                      type="button"
                      className={BUTTON}
                      aria-label={`Edit ${nameOf(file)}`}
                      onClick={() => setEditing(file)}
                    >
                      Edit…
                    </button>
                    <button
                      type="button"
                      className={BUTTON}
                      aria-label={`Delete ${nameOf(file)}`}
                      onClick={() => changing.remove(file.id)}
                    >
                      Delete
                    </button>
                  </>
                ) : null}
              </span>
              {said.has(file.id) ? (
                <span role="status" className="text-supporting">
                  {said.get(file.id)}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
        {cut ? (
          <p className="px-2 py-2 text-supporting text-(--office-muted)">{EMBEDDED_COPY.cut}</p>
        ) : null}
      </>
    );
  })();

  return (
    <div
      {...(add ? drop : {})}
      data-pdf-embedded-files={over ? 'over' : ''}
      className={
        over ? 'rounded-control outline-2 outline-dashed outline-(--office-focus)' : undefined
      }
    >
      {head}
      {body}
      {changing && editing ? (
        <PdfEmbeddedFileDialog
          file={editing.file}
          onSave={(change) => changing.edit(editing.id, change)}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </div>
  );
}
