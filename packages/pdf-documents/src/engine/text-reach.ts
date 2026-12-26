// Where text a content stream sets lies (ISO 32000-1, 9.4), as far as it is known without its font's own measures.
import { PdfName, PdfRef, type PdfDict } from '@libpdf/core';
import type { PageMatrix } from '../engine-contract';
import type { Box } from '../mark';
import { boundsUnder } from '../redaction-boxes';
import { PageView } from '../page-view';
import type { ContentState } from './content-state';
import { IDENTITY } from './object-matrix';

/** Where text is set: where its last known glyph ended, its line's start, and how far text went since at the most. */
export type Pen = { at: PageMatrix; readonly line: PageMatrix; known: boolean; far: number };
export const PEN: Readonly<Pen> = { at: IDENTITY, line: IDENTITY, known: true, far: 0 };
/** The most of its size a glyph moves the pen by, and reaches above or below its line. */
export const GLYPH_REACH = 1.5;

export const isSetDownwards = (font: PdfDict | null): boolean => {
  const encoding = font?.get('Encoding');
  // Written as a stream of its own, an encoding may say either.
  return (
    encoding instanceof PdfRef || (encoding instanceof PdfName && encoding.value.endsWith('V'))
  );
};

/** The bounds text shown now stays within, whatever its font says of its glyphs; moves the pen's furthest on. */
export function reachOfText(
  shown: readonly (readonly number[] | number)[],
  { text, matrix }: ContentState,
  pen: Pen,
): Box {
  const size = Math.abs(text.size);
  const each = size * GLYPH_REACH + Math.abs(text.charSpace) + Math.abs(text.wordSpace);
  const far = shown.reduce<number>(
    (sum, part) =>
      sum + (typeof part === 'number' ? (Math.abs(part) / 1000) * size : part.length * each),
    pen.far,
  );
  pen.far = far;
  const across = far * Math.abs(text.scale);
  const up = size * GLYPH_REACH + Math.abs(text.rise);
  // Text set downwards goes as far down as other text goes across; a move back goes as far left at the most.
  const down = isSetDownwards(text.font) ? up + far : up;
  const isMovedBack =
    text.charSpace < 0 || shown.some((part) => typeof part === 'number' && part > 0);
  return boundsUnder(
    [isMovedBack ? -size - across : -size, -down, across, up],
    PageView.compose(pen.at, matrix),
  );
}
