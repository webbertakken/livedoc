// New PDF documents made of a PDF's pages (docs/specs/035-pdf-documents/organising-pages.md "Deleting, extracting and
// replacing": Extract; "Splitting"): the PDF baked once, every live change in it, then each part's pages kept of the
// bake, the other pages gone as a delete takes them, and stored as a PDF document of its own, beside this one. A bake
// refused makes nothing; a document refused stops it, those made staying. More parts than `PDF_SPLIT_MAX_PARTS` are
// refused before anything is baked.
import type * as Y from 'yjs';
import { PDF_SPLIT_MAX_PARTS, type PdfEngine } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { bakeForDownload, bakeProblemOf, type PdfDownload, type ReadPicture } from './download-pdf';
import { openPdfFile, PDF_ARRIVAL_COPY, type PdfArrivalRefusal } from './open-pdf-file';
import type { PdfHome } from './pdf-home';

/** What making the documents says `(default)` (organising-pages.md "Errors"). */
export const PdfPagesDocumentsCopy = {
  failed: "These pages couldn't be made into a PDF document. Try again.",
  stopped: (made: number, of: number) => `${made} of ${of} PDF documents were made.`,
  made: (names: readonly string[]) =>
    names.length === 1
      ? `“${names[0]}” made, beside this one.`
      : `${names.length} PDF documents made, beside this one.`,
} as const;

/** One document to make: its pages, by index in the live order, and its name. */
export type PdfPagesPart = { readonly indexes: readonly number[]; readonly name: string };

/** A PDF document made of a part, or what refused it. */
export type PdfPagesStored =
  | { readonly ok: true; readonly documentId: string }
  | { readonly ok: false; readonly refusal: PdfArrivalRefusal };

export type PdfPagesDeps = {
  /** The bake of this PDF, every live change in it. */
  readonly bake: () => Promise<PdfDownload>;
  /** The pages at the indexes, of the bake, as a new PDF; null where they cannot be kept. */
  readonly keepPages: (
    bytes: Uint8Array,
    indexes: readonly number[],
  ) => Promise<Uint8Array<ArrayBuffer> | null>;
  /** Stores the bytes as a new PDF document of that name, beside this one. */
  readonly store: (name: string, bytes: Uint8Array<ArrayBuffer>) => Promise<PdfPagesStored>;
};

export type PdfPagesMade = { readonly documentId: string; readonly name: string };

export type PdfDocumentsMade =
  | { readonly ok: true; readonly made: readonly PdfPagesMade[] }
  | {
      readonly ok: false;
      readonly reason: 'too-many' | 'bake' | 'cut' | PdfArrivalRefusal;
      /** What a person is told. */
      readonly problem: string;
      readonly made: readonly PdfPagesMade[];
    };

/** A part with its pages already kept, as a plan that weighs them has them. */
export type PdfPagesKept = PdfPagesPart & { readonly bytes?: Uint8Array<ArrayBuffer> };

/**
 * The parts known only once the bake is at hand (Split by file size): planned from the bake's bytes, each with its
 * pages kept where the plan kept them; null where pages could not be kept.
 */
export type PdfPartsPlan = (baked: Uint8Array) => Promise<readonly PdfPagesKept[] | null>;

/**
 * Makes a PDF document of each part, in order; `what` names the fingerprint of a refusal, `tooMany` what is said past
 * the most parts.
 */
export async function makePdfDocuments(
  planned: readonly PdfPagesPart[] | PdfPartsPlan,
  deps: PdfPagesDeps,
  how: { readonly what: 'extract' | 'split'; readonly tooMany: string },
): Promise<PdfDocumentsMade> {
  const made: PdfPagesMade[] = [];
  let of = typeof planned === 'function' ? 0 : planned.length;
  const stopped = (
    reason: Extract<PdfDocumentsMade, { ok: false }>['reason'],
    problem: string,
  ): PdfDocumentsMade => {
    debugLog(`[pdf] ${how.what}-refused reason=${reason} made=${made.length}`);
    const said =
      made.length > 0 ? `${PdfPagesDocumentsCopy.stopped(made.length, of)} ${problem}` : problem;
    return { ok: false, reason, problem: said, made };
  };
  if (typeof planned !== 'function') {
    if (planned.length === 0) return { ok: true, made };
    if (planned.length > PDF_SPLIT_MAX_PARTS) return stopped('too-many', how.tooMany);
  }
  const baked = await deps.bake();
  if (!baked.ok) return stopped('bake', bakeProblemOf(baked));
  const parts: readonly PdfPagesKept[] | null =
    typeof planned === 'function' ? await planned(baked.bytes) : planned;
  if (!parts) return stopped('cut', PdfPagesDocumentsCopy.failed);
  of = parts.length;
  if (parts.length > PDF_SPLIT_MAX_PARTS) return stopped('too-many', how.tooMany);
  for (const { indexes, name, bytes: kept } of parts) {
    const bytes = kept ?? (await deps.keepPages(baked.bytes, indexes));
    if (!bytes) return stopped('cut', PdfPagesDocumentsCopy.failed);
    const stored = await deps.store(name, bytes);
    if (!stored.ok) return stopped(stored.refusal, PDF_ARRIVAL_COPY[stored.refusal]);
    made.push({ documentId: stored.documentId, name });
  }
  return { ok: true, made };
}

/**
 * Stores a part as a new PDF document of `ownerId`'s, filed beside the document `beside` and kept where this PDF is:
 * in This Browser where it is.
 */
export const pdfPagesStore =
  (ownerId: string, home: PdfHome, beside: string): PdfPagesDeps['store'] =>
  async (name, bytes) => {
    const opened = await openPdfFile(
      ownerId,
      { name: `${name}.pdf`, size: bytes.byteLength, arrayBuffer: async () => bytes.buffer },
      { beside },
      home === 'this-browser' ? 'browser' : 'livedoc',
    );
    return opened.ok ? { ok: true, documentId: opened.documentId } : opened;
  };

/** What makes the documents of an open PDF: its bake with every live change, its engine's pages kept, the store. */
export const pdfPagesDeps = ({
  engine,
  doc,
  documentName,
  readStored,
  readPicture,
  store,
}: {
  readonly engine: Pick<PdfEngine, 'bake' | 'keepPages'>;
  readonly doc: Y.Doc;
  readonly documentName: string;
  readonly readStored: () => Promise<Uint8Array<ArrayBuffer>>;
  readonly readPicture?: ReadPicture | undefined;
  readonly store: PdfPagesDeps['store'];
}): PdfPagesDeps => ({
  bake: () =>
    bakeForDownload({
      engine,
      doc,
      documentName,
      readStored,
      ...(readPicture ? { readPicture } : {}),
    }),
  keepPages: (bytes, indexes) => engine.keepPages(bytes, indexes),
  store,
});
