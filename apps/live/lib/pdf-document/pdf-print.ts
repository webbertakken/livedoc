// What File > Print hands the browser (docs/specs/035-pdf-documents/files-print-and-sync.md "Printing"): the bake, or
// the stored file as it arrived, cut to the pages chosen; or, where the browser cannot print a PDF it is handed, the
// chosen pages drawn at PDF_PRINT_DPI with the live marks over them. Always light paper: nothing of Dark pages, of a
// selection or of anyone's presence. A comments summary follows the pages: its own pages in the one PDF, or its
// text after the pictures. Blank prints every fillable field emptied, baked from a copy. The browser's canvas encodes
// the pictures, so that half is proven in a browser.
import type * as Y from 'yjs';
import {
  CommentsSummary,
  PDF_PRINT_DPI,
  type BakeGuard,
  type Mark,
  type PageInfo,
  type PdfEngine,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { bakeForDownload, type ReadPicture } from './download-pdf';
import { blankCopy, fieldsOfPages } from './pdf-print-blank';
import type { PdfThumbnailPicture } from './pdf-thumbnail';

/**
 * What a person chose: the pages by index (null for all), whether the live marks print, whether the comments summary
 * follows them (marks too), and whether the fields print blank.
 */
export type PdfPrintChoice = {
  readonly pages: readonly number[] | null;
  readonly marks: boolean;
  readonly summary?: true;
  readonly blank?: true;
};

/** One page drawn for print: its picture as a JPEG and the page's size in points. */
export type PdfPrintPicture = {
  readonly jpeg: Uint8Array<ArrayBuffer>;
  readonly width: number;
  readonly height: number;
};

export type PdfPrintMade =
  | { readonly ok: true; readonly way: 'pdf'; readonly bytes: Uint8Array<ArrayBuffer> }
  | {
      readonly ok: true;
      readonly way: 'pictures';
      readonly pictures: readonly PdfPrintPicture[];
      /** The comments summary as text, after the pictures. */
      readonly summary?: string;
    }
  | {
      readonly ok: false;
      readonly step: 'bake' | 'cut' | 'summary' | 'draw';
      /** The page a guard refused the bake for (editing-text.md "Guards"). */
      readonly guard?: BakeGuard;
    };

// A printed picture's JPEG quality: past what a print shows.
const PRINT_QUALITY = 0.92;
const POINTS_AN_INCH = 72;

export type PdfPrintDeps = {
  engine: Pick<PdfEngine, 'bake' | 'cutPages' | 'appendPdf' | 'drawPage' | 'fields'>;
  doc: Y.Doc | null;
  documentName: string;
  readStored: () => Promise<Uint8Array<ArrayBuffer>>;
  /** A picture a mark names (a custom stamp's), read from where the document holds it. */
  readPicture?: ReadPicture;
  pages: readonly PageInfo[];
  /** Draw the pages as pictures: the browser cannot print a PDF, or the file allows only a rough print. */
  pictures: boolean;
  /** The live marks on a page. */
  marksOn: (page: PageInfo) => readonly Mark[];
  /** The comments summary of the pages printed (null for all), or null with no thread on them. */
  summaryOf?: (printed: readonly number[] | null) => CommentsSummary | null;
  /** The summary written as a PDF; null where it cannot be. */
  writeSummary?: (summary: CommentsSummary) => Promise<Uint8Array<ArrayBuffer> | null>;
  /** A page and its marks as a JPEG (pdf-thumbnail-canvas.ts). */
  encode: (
    picture: PdfThumbnailPicture,
    quality: number,
  ) => Promise<Uint8Array<ArrayBuffer> | null>;
};

export async function makePrint(choice: PdfPrintChoice, deps: PdfPrintDeps): Promise<PdfPrintMade> {
  const chosen = choice.pages ?? deps.pages.map((_, index) => index);
  const summary = choice.summary ? (deps.summaryOf?.(choice.pages) ?? null) : null;
  const made = deps.pictures
    ? await drawn(chosen, choice, deps)
    : await filed(chosen, choice, deps);
  const withSummary = made.ok && summary ? await summed(made, summary, deps) : made;
  const marks = summary ? 'summary' : choice.marks ? 'yes' : 'no';
  // Pictures are drawn with the fields' values: Blank is not offered there.
  const fields = choice.blank && !deps.pictures ? 'blank' : 'values';
  debugLog(
    withSummary.ok
      ? `[pdf] printed pages=${chosen.length} marks=${marks} fields=${fields} way=${withSummary.way}`
      : `[pdf] print-failed step=${withSummary.step}`,
  );
  return withSummary;
}

// The summary after the pages: its own pages in the one PDF, or its text after the pictures.
async function summed(
  made: Extract<PdfPrintMade, { ok: true }>,
  summary: CommentsSummary,
  deps: PdfPrintDeps,
): Promise<PdfPrintMade> {
  if (made.way === 'pictures') return { ...made, summary: CommentsSummary.text(summary) };
  const written = await deps.writeSummary?.(summary);
  const joined = written ? await deps.engine.appendPdf(made.bytes, written) : null;
  return joined ? { ok: true, way: 'pdf', bytes: joined } : { ok: false, step: 'summary' };
}

async function filed(
  chosen: readonly number[],
  choice: PdfPrintChoice,
  deps: PdfPrintDeps,
): Promise<PdfPrintMade> {
  // Document only: the stored file as it arrived, whatever was changed since.
  const doc = choice.marks ? deps.doc : null;
  const baked = await bakeForDownload({
    engine: deps.engine,
    doc: choice.blank ? blankCopy(doc, await fieldsOfPages(deps.engine, deps.pages.length)) : doc,
    documentName: deps.documentName,
    readStored: deps.readStored,
    ...(deps.readPicture ? { readPicture: deps.readPicture } : {}),
  });
  if (!baked.ok) return { ok: false, step: 'bake', ...(baked.guard ? { guard: baked.guard } : {}) };
  if (choice.pages === null) return { ok: true, way: 'pdf', bytes: baked.bytes };
  const cut = await deps.engine.cutPages(baked.bytes, chosen);
  return cut ? { ok: true, way: 'pdf', bytes: cut } : { ok: false, step: 'cut' };
}

async function drawn(
  chosen: readonly number[],
  choice: PdfPrintChoice,
  deps: PdfPrintDeps,
): Promise<PdfPrintMade> {
  const pictures: PdfPrintPicture[] = [];
  for (const index of chosen) {
    const page = deps.pages[index]!;
    // Drawn as it prints: what shows only when printing with it (document-tools.md "A watermark").
    const bitmap = await deps.engine.drawPage(
      index,
      PDF_PRINT_DPI / POINTS_AN_INCH,
      0,
      [],
      'print',
    );
    const jpeg = bitmap
      ? await deps.encode(
          { bitmap, marks: choice.marks ? deps.marksOn(page) : [], page },
          PRINT_QUALITY,
        )
      : null;
    if (!jpeg) return { ok: false, step: 'draw' };
    pictures.push({ jpeg, width: page.width, height: page.height });
  }
  return { ok: true, way: 'pictures', pictures };
}
