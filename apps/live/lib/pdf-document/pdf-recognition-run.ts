// One run of text recognition (docs/specs/035-pdf-documents/scans.md "Recognising", "What recognition gives"): the
// pages asked for, in the order given (those in view first), each drawn by the engine at its picture's own resolution
// within PDF_OCR_MIN_DPI to PDF_OCR_MAX_DPI, read by the first worker free, and its words written into the live
// changes at once, so what is done is kept whatever happens after. Pages are shared among the workers; the engine
// draws one at a time. A page that fails is said and the rest carry on; a language that will not load, or memory run
// out, ends the run.
import {
  PDF_OCR_LOW_CONFIDENCE,
  PDF_OCR_MAX_DPI,
  PDF_OCR_MIN_DPI,
  RecognisedPage,
  type PageName,
  type PdfEngine,
} from '@livedoc/pdf-documents';
import type { Recogniser } from './pdf-recognition-client';
import type { RecognitionLanguage } from './pdf-recognition-languages';
import { wordsOfTsv, wordsOnPage } from './pdf-recognition-words';

/** A page to read: where it stands, its name, its shown width in points, and its picture's resolution. */
export type RecognitionPage = {
  readonly index: number;
  readonly name: PageName;
  readonly width: number;
  readonly dpi: number;
};

/** How a run ended: what was read, the pages that failed or held no words (as page numbers), and why it stopped. */
export type RecognitionSummary = {
  readonly done: number;
  readonly failed: readonly number[];
  readonly empty: readonly number[];
  readonly lowConfidence: number;
  readonly ended: 'done' | 'cancelled' | 'load' | 'memory';
};

export type RecognitionRunDeps = {
  readonly engine: Pick<PdfEngine, 'drawPage'>;
  readonly recogniser: Recogniser;
  readonly pages: readonly RecognitionPage[];
  readonly languages: readonly { readonly code: RecognitionLanguage; readonly url: string }[];
  /** After each page, read or not: how many are done of how many. */
  readonly onProgress: (done: number, total: number) => void;
  /** Keeps a page's words; false where the live changes refused them. */
  readonly write: (page: PageName, recognised: RecognisedPage) => boolean;
  /** The data loaded: its bytes, and whether the browser's cache held it. */
  readonly onLoaded: (bytes: number, cached: boolean) => void;
  readonly isCancelled: () => boolean;
};

const POINTS_AN_INCH = 72;

/** The resolution a page is drawn at for recognition. */
export const drawingDpi = (dpi: number): number =>
  Math.min(PDF_OCR_MAX_DPI, Math.max(PDF_OCR_MIN_DPI, dpi));

export async function runRecognition(deps: RecognitionRunDeps): Promise<RecognitionSummary> {
  const { engine, recogniser, pages, languages } = deps;
  const failed: number[] = [];
  const empty: number[] = [];
  let lowConfidence = 0;
  let done = 0;
  let ended: RecognitionSummary['ended'] = 'done';
  const summary = (): RecognitionSummary => ({
    done,
    failed: failed.sort((a, b) => a - b),
    empty: empty.sort((a, b) => a - b),
    lowConfidence,
    ended: deps.isCancelled() ? 'cancelled' : ended,
  });

  const loaded = await recogniser.load(languages);
  if (!loaded.ok) {
    if (loaded.failure === 'load' || loaded.failure === 'memory') ended = loaded.failure;
    return summary();
  }
  deps.onLoaded(loaded.bytes, loaded.cached);

  let next = 0;
  // The engine draws one page at a time: each reader waits for the one before it to be drawn.
  let drawing: Promise<unknown> = Promise.resolve();
  const readOne = async (page: RecognitionPage): Promise<void> => {
    const dpi = drawingDpi(page.dpi);
    const drawn = drawing.then(() => engine.drawPage(page.index, dpi / POINTS_AN_INCH, 0));
    drawing = drawn.catch(() => null);
    const bitmap = await drawn.catch(() => null);
    if (deps.isCancelled() || ended !== 'done') return;
    if (!bitmap) {
      failed.push(page.index + 1);
      return;
    }
    // The engine may draw a large page smaller than asked: its words are placed by the scale it was drawn at.
    const scale = bitmap.width / page.width;
    const read = await recogniser.recognise(bitmap, Math.round(scale * POINTS_AN_INCH));
    if (deps.isCancelled() || ended !== 'done') return;
    if (!read.ok) {
      if (read.failure === 'memory' || read.failure === 'load') ended = read.failure;
      else if (read.failure === 'page') failed.push(page.index + 1);
      return;
    }
    const words = wordsOnPage(wordsOfTsv(read.tsv), bitmap.toView, scale);
    const recognised = RecognisedPage.of(
      words,
      languages.map(({ code }) => code),
      page.dpi,
    );
    if (!recognised) {
      empty.push(page.index + 1);
      return;
    }
    if (!deps.write(page.name, recognised)) {
      failed.push(page.index + 1);
      return;
    }
    lowConfidence += recognised.words.filter(
      (word) => word.confidence < PDF_OCR_LOW_CONFIDENCE,
    ).length;
  };

  const reader = async (): Promise<void> => {
    while (next < pages.length && !deps.isCancelled() && ended === 'done') {
      const page = pages[next]!;
      next += 1;
      await readOne(page);
      done += 1;
      deps.onProgress(done, pages.length);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, recogniser.size) }, reader));
  return summary();
}
