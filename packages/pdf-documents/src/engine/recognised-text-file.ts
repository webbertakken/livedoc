// A scan's recognised words in the file (docs/specs/035-pdf-documents/scans.md "Writing it into the file"): each page's
// words as invisible text over its picture, word for word in its box, in Helvetica, as one content stream appended
// to the page. The page's own content is kept as it was, wrapped so its graphics state does not reach the words.
import { ops, PdfDict, PdfName, PdfRef, PdfString, type PDF, type PDFPage } from '@libpdf/core';
import { Helvetica } from '../helvetica';
import type { Box } from '../mark';
import type { PageName } from '../page-name';
import type { RecognisedPage } from '../recognised-page';
import { inherited } from './inherited';

/** What writing the words did: the pages written, the words, and those with no character Helvetica writes. */
export type RecognisedTextWritten = {
  readonly pages: number;
  readonly words: number;
  readonly dropped: number;
};

/** Render mode 3: neither filled nor stroked (ISO 32000-2, 9.3.6). */
const INVISIBLE = 3;
/** The height of Helvetica from its lowest letters to its tallest, in thousandths of the size. */
const FACE_HEIGHT = Helvetica.ascent + Helvetica.descent;

/** A word's WinAnsi codes, each character Helvetica cannot write left out. */
const codesOf = (text: string): number[] =>
  Array.from(text, (character) => character.codePointAt(0)!)
    .filter(Helvetica.writes)
    .map(Helvetica.code);

/** The name the words' font is given among the page's fonts, numbered on where the page holds it. */
const FONT_NAME = 'LiveDocRecognised';

const dictOf = (pdf: PDF, value: unknown): PdfDict | null => {
  const read = value instanceof PdfRef ? pdf.getObject(value) : value;
  return read instanceof PdfDict ? read : null;
};

/**
 * Adds Helvetica in WinAnsi to the page's fonts under a name of its own, never reusing a Helvetica the file holds,
 * whose encoding may be another; answers its name.
 */
function addFont(pdf: PDF, page: PDFPage): string {
  const resources = dictOf(pdf, page.dict.get('Resources'))!;
  let fonts = dictOf(pdf, resources.get('Font'));
  if (!fonts) {
    fonts = new PdfDict();
    resources.set('Font', fonts);
  }
  let name = FONT_NAME;
  for (let n = 1; fonts.has(name); n += 1) name = `${FONT_NAME}${n}`;
  fonts.set(
    name,
    PdfDict.of({
      Type: PdfName.of('Font'),
      Subtype: PdfName.of('Type1'),
      BaseFont: PdfName.of('Helvetica'),
      Encoding: PdfName.of('WinAnsiEncoding'),
    }),
  );
  return name;
}

/**
 * Gives a page that takes its resources from the pages above it a dictionary of its own holding theirs, so a font
 * added to it leaves every other resource the page draws with.
 */
function ownResources(pdf: PDF, page: PDFPage): void {
  if (page.dict.has('Resources')) return;
  const above = inherited(pdf, page.dict, 'Resources');
  const own = new PdfDict();
  for (const [key, value] of dictOf(pdf, above) ?? []) own.set(key, value);
  page.dict.set('Resources', own);
}

/** A word as it is set: its WinAnsi codes, its size, how far it is scaled across, and where its baseline starts. */
type SetWord = {
  readonly codes: readonly number[];
  readonly size: number;
  readonly scale: number;
  readonly x: number;
  readonly y: number;
};

/** A word set in its box; null for a word with no box, or none of whose characters Helvetica writes. */
function setWord(text: string, [left, bottom, right, top]: Box): SetWord | null {
  const codes = codesOf(text);
  const width = codes.reduce((sum, code) => sum + Helvetica.width(code), 0);
  if (width === 0 || right <= left || top <= bottom) return null;
  const size = ((top - bottom) * 1000) / FACE_HEIGHT;
  const scale = ((right - left) * 1000 * 100) / (width * size);
  return { codes, size, scale, x: left, y: bottom + (Helvetica.descent * size) / 1000 };
}

/** The operators setting each word invisible, in the font named. */
const wordOperators = (font: string, set: readonly SetWord[]) =>
  set.flatMap(({ codes, size, scale, x, y }) => [
    ops.setFont(font, size),
    ops.setHorizontalScale(scale),
    ops.setTextMatrix(1, 0, 0, 1, x, y),
    ops.showText(new PdfString(Uint8Array.from(codes))),
  ]);

/** Writes each page's recognised words held in `pages` onto it; a page the file does not hold takes none. */
export function writeRecognisedText(
  pdf: PDF,
  pages: ReadonlyMap<PageName, PDFPage>,
  recognised: ReadonlyMap<PageName, RecognisedPage>,
): RecognisedTextWritten {
  let written = 0;
  let words = 0;
  let dropped = 0;
  for (const [name, { words: read }] of recognised) {
    const page = pages.get(name);
    if (!page) continue;
    const set = read.flatMap((word) => setWord(word.text, word.box) ?? []);
    dropped += read.length - set.length;
    if (set.length === 0) continue;
    ownResources(pdf, page);
    page.drawOperators([
      ops.pushGraphicsState(),
      ops.beginText(),
      ops.setTextRenderMode(INVISIBLE),
      ...wordOperators(addFont(pdf, page), set),
      ops.endText(),
      ops.popGraphicsState(),
    ]);
    written += 1;
    words += set.length;
  }
  return { pages: written, words, dropped };
}
