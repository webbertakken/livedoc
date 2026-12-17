'use client';

// File > Print and ⌘P on a PDF's surface (docs/specs/035-pdf-documents/files-print-and-sync.md "Printing"): LiveDoc's
// small dialog first, then the print made (pdf-print.ts) and handed to the browser (print-frame.ts). A file that asks
// not to be printed dims Print with the reason, and ⌘P says it; ⌘P is never the browser's print of LiveDoc's page.
import { useCallback, useMemo, useState, type KeyboardEvent } from 'react';
import type * as Y from 'yjs';
import type {
  CommentsSummary,
  Mark,
  PageInfo,
  PdfEngine,
  PdfPermissions,
} from '@livedoc/pdf-documents';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { PRINT } from './pdf-menus';
import { pdfEditGuardProblem, type ReadPicture } from './download-pdf';
import { makePrint, type PdfPrintChoice } from './pdf-print';
import { encodePdfThumbnail } from './pdf-thumbnail-canvas';
import { printInFrame } from './print-frame';

/** Print's label where the file asks not to be printed. */
export const PRINT_NOT_ALLOWED_LABEL = 'Print (this PDF asks not to be printed)';
/** Said when ⌘P meets a file that asks not to be printed. */
export const PRINT_REFUSED_COPY = 'This PDF asks not to be printed.';
/** Said when a print cannot be made. */
export const PRINT_FAILED_COPY = 'This PDF couldn’t be printed.';

export type PdfPrintSource = {
  engine: Pick<PdfEngine, 'bake' | 'cutPages' | 'appendPdf' | 'drawPage' | 'fields'>;
  doc: Y.Doc;
  /** Its interactive form: Fields (with their values, or Blank) is offered where it has fields. */
  form: 'none' | 'fields' | 'xfa';
  pages: readonly PageInfo[];
  permissions: PdfPermissions;
  marksOn: (page: PageInfo) => readonly Mark[];
  /** The stored file's bytes, read again from where they are held. */
  readStored: () => Promise<Uint8Array<ArrayBuffer>>;
  /** A picture a mark names (a custom stamp's), read from where the document holds it. */
  readPicture?: ReadPicture;
  /**
   * The comments summary a print may end with (comments.md "Summary"): offered where the PDF holds a thread; the threads
   * on the pages printed (null for all), or null where none is on them; and the summary written as a PDF.
   */
  summary?: {
    readonly offered: boolean;
    readonly of: (printed: readonly number[] | null) => CommentsSummary | null;
    readonly write: (summary: CommentsSummary) => Promise<Uint8Array<ArrayBuffer> | null>;
  };
};

/** How the dialog opens: as Print does, or with the comments summary chosen (the comments panel's Print with comments). */
type Asking = 'no' | 'print' | 'with-summary';

/** Whether this browser draws a PDF it is handed; one that says it does not prints pictures (files-print-and-sync.md). */
const printsPdf = (): boolean => navigator.pdfViewerEnabled !== false;

export function usePdfPrint({
  source,
  documentName,
  onProblem,
}: {
  // The open PDF; null while none is.
  source: PdfPrintSource | null;
  documentName: string;
  onProblem: (problem: string) => void;
}) {
  const [asking, setAsking] = useState<Asking>('no');
  const allowed = source?.permissions.print ?? false;
  // Blank is offered where the PDF has fields and is printed as a PDF, not drawn as pictures.
  const pictures = source ? !source.permissions.printSharp || !printsPdf() : true;
  const blankOffered = source?.form === 'fields' && !pictures;

  // Reached only with a PDF open: the action and ⌘P are there only then.
  const openAs = useCallback(
    (as: Exclude<Asking, 'no'>) => {
      if (!allowed) {
        debugLog('[pdf] print-refused');
        onProblem(PRINT_REFUSED_COPY);
        return;
      }
      setAsking(as);
    },
    [allowed, onProblem],
  );
  const open = useCallback(() => openAs('print'), [openAs]);
  /** Print with comments: the dialog with the comments summary chosen. */
  const openWithSummary = useCallback(() => openAs('with-summary'), [openAs]);

  const print = useCallback(
    async (choice: PdfPrintChoice) => {
      setAsking('no');
      if (!source) return;
      const made = await makePrint(choice, {
        engine: source.engine,
        doc: source.doc,
        documentName,
        readStored: source.readStored,
        ...(source.readPicture ? { readPicture: source.readPicture } : {}),
        pages: source.pages,
        pictures,
        marksOn: source.marksOn,
        ...(source.summary
          ? { summaryOf: source.summary.of, writeSummary: source.summary.write }
          : {}),
        encode: encodePdfThumbnail,
      }).catch((error: unknown) => {
        debugLog('[pdf] print-failed step=bake', String(error));
        return null;
      });
      if (!made?.ok)
        return onProblem(made?.guard ? pdfEditGuardProblem(made.guard) : PRINT_FAILED_COPY);
      track('Pdf', 'Exported', 'Print');
      await printInFrame(made).catch((error: unknown) => {
        debugLog('[pdf] print-failed step=frame', String(error));
        onProblem(PRINT_FAILED_COPY);
      });
    },
    [source, documentName, onProblem, pictures],
  );

  const actions = useMemo<OfficeActions>(
    () =>
      source
        ? {
            [PRINT]: {
              run: open,
              disabled: !allowed,
              ...(allowed ? {} : { label: PRINT_NOT_ALLOWED_LABEL }),
            },
          }
        : {},
    [source, allowed, open],
  );

  /** ⌘P anywhere on the surface: Print, or why not; true where it was taken. */
  const onKey = useCallback(
    (event: KeyboardEvent<HTMLElement>): boolean => {
      const command = (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey;
      if (!source || !command || event.key.toLowerCase() !== 'p') return false;
      event.preventDefault();
      open();
      return true;
    },
    [source, open],
  );

  return {
    actions,
    onKey,
    openWithSummary,
    allowed,
    dialog: {
      open: asking !== 'no',
      onClose: () => setAsking('no'),
      onPrint: print,
      summaryOffered: source?.summary?.offered ?? false,
      summaryChosen: asking === 'with-summary',
      blankOffered,
    },
  };
}
