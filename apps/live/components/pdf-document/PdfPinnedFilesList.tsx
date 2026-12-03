'use client';

// The Pinned files in the Embedded files panel (docs/specs/035-pdf-documents/document-tools.md "Embedded files";
// marks.md "Making a mark": A Pinned file): each by its name, size and page, saved again by its key, a file that runs on
// a computer carrying the warning line. Everyone who reads the document sees and saves them; none is opened.
import { useContext, useMemo, useState, useSyncExternalStore } from 'react';
import { EmbeddedFile, type PageInfo, type PinnedFileMark } from '@livedoc/pdf-documents';
import { track } from '@/lib/telemetry';
import type { PdfMarksStore } from '@/lib/pdf-document/pdf-marks-store';
import { pdfSizeText } from '@/lib/pdf-document/pdf-pill';
import { PINNED_FILE_COPY, savePinnedFile } from '@/lib/pdf-document/pdf-pinned-file';
import { PdfStampPicturesContext } from '@/lib/pdf-document/pdf-stamp-pictures';
import { EMBEDDED_COPY } from './PdfEmbeddedFilesPanel';

const BUTTON =
  'touch-target relative h-row rounded-full border border-(--office-line) px-3 text-body text-(--office-primary) outline-none hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus) disabled:opacity-40';

/** The Pinned files on the pages, in page order, each with its page's number from 1. */
export function pinnedFilesOf(
  byPage: ReturnType<PdfMarksStore['get']>,
  pages: readonly PageInfo[],
): { mark: PinnedFileMark; page: number }[] {
  return pages.flatMap((page, at) =>
    (byPage.get(page.name) ?? [])
      .filter((mark): mark is PinnedFileMark => mark.kind === 'pinned')
      .map((mark) => ({ mark, page: at + 1 })),
  );
}

export function PdfPinnedFilesList({
  marks,
  pages,
}: {
  marks: PdfMarksStore;
  pages: readonly PageInfo[];
}) {
  const byPage = useSyncExternalStore(marks.subscribe, marks.get, marks.get);
  const pinned = useMemo(() => pinnedFilesOf(byPage, pages), [byPage, pages]);
  const read = useContext(PdfStampPicturesContext);
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());
  if (pinned.length === 0 || !read) return null;

  const save = async (mark: PinnedFileMark) => {
    const saved = await savePinnedFile(mark.file, read);
    if (saved) track('Pdf', 'Exported', 'PinnedFile');
    setFailed((before) => {
      const next = new Set(before);
      if (saved) next.delete(mark.id);
      else next.add(mark.id);
      return next;
    });
  };

  return (
    <ul aria-label="Pinned files" className="flex flex-col gap-1 py-1">
      {pinned.map(({ mark, page }) => (
        <li
          key={mark.id}
          data-pdf-pinned-file={mark.id}
          className="flex flex-col gap-1 rounded-control px-2 py-2 hover:bg-(--office-hover)"
        >
          <span className="text-body break-all">{mark.file.name}</span>
          <span className="text-supporting text-(--office-muted)">
            {[pdfSizeText(mark.file.size), mark.file.type || null, `Pinned on page ${page}`]
              .filter(Boolean)
              .join(' · ')}
          </span>
          {EmbeddedFile.of({ ...mark.file, description: '' }).runs ? (
            <span className="text-supporting text-(--office-ink)">{EMBEDDED_COPY.runs}</span>
          ) : null}
          <span className="mt-1 flex gap-2">
            <button
              type="button"
              className={BUTTON}
              aria-label={`Save ${mark.file.name}`}
              onClick={() => void save(mark)}
            >
              Save
            </button>
          </span>
          {failed.has(mark.id) ? (
            <span role="status" className="text-supporting">
              {PINNED_FILE_COPY.not_saved}
            </span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
