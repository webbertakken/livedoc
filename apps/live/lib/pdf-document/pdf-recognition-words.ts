// What Tesseract reads off a page, turned into the page's recognised words (docs/specs/035-pdf-documents/scans.md
// "What recognition gives"): its TSV, one row a word with its box in the bitmap's pixels and a confidence in percent,
// read in its own reading order; each box taken back through the bitmap's place to page points, a line starting where
// Tesseract's block, paragraph or line changes. Pure.
import type { PageMatrix, RecognisedWord } from '@livedoc/pdf-documents';

/** One word as Tesseract read it, in the bitmap's pixels from its top left. */
export type PixelWord = {
  readonly text: string;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  /** In percent; -1 where Tesseract gives none. */
  readonly confidence: number;
  readonly line: boolean;
};

// The TSV's columns: level, page, block, paragraph, line, word, left, top, width, height, confidence, text.
const WORD_LEVEL = '5';
const COLUMNS = 12;

/** The words of Tesseract's TSV, in its order; rows that are no word, or a word of no characters, are skipped. */
export function wordsOfTsv(tsv: string): PixelWord[] {
  const words: PixelWord[] = [];
  let lineAt = '';
  for (const row of tsv.split('\n')) {
    const cells = row.split('\t');
    if (cells.length < COLUMNS || cells[0] !== WORD_LEVEL) continue;
    const text = cells
      .slice(COLUMNS - 1)
      .join('\t')
      .trim();
    const [left, top, width, height, confidence] = cells.slice(6, 11).map(Number);
    if (text === '' || ![left, top, width, height, confidence].every(Number.isFinite)) continue;
    const at = cells.slice(1, 5).join('.');
    words.push({
      text,
      left: left!,
      top: top!,
      width: width!,
      height: height!,
      confidence: confidence!,
      line: at !== lineAt,
    });
    lineAt = at;
  }
  return words;
}

/**
 * The words in page points: `toView` places the page in view points as the bitmap was drawn, `scale` its pixels a
 * view point. A confidence Tesseract does not give reads as none.
 */
export function wordsOnPage(
  words: readonly PixelWord[],
  toView: PageMatrix,
  scale: number,
): RecognisedWord[] {
  const [a, b, c, d, e, f] = toView;
  const determinant = a * d - b * c;
  if (determinant === 0 || !(scale > 0)) return [];
  const onPage = (px: number, py: number): [number, number] => {
    const x = px / scale - e;
    const y = py / scale - f;
    return [(d * x - c * y) / determinant, (a * y - b * x) / determinant];
  };
  return words.map((word) => {
    const [x0, y0] = onPage(word.left, word.top);
    const [x1, y1] = onPage(word.left + word.width, word.top + word.height);
    return {
      text: word.text,
      box: [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)],
      confidence: Math.max(0, word.confidence) / 100,
      line: word.line,
    };
  });
}
