// Where a redaction's overlay words sit once it is applied (docs/specs/035-pdf-documents/redaction-and-protection.md
// "A redaction mark": Look when applied): in each box it covers, once on one line across its middle, or repeated in
// rows from its top until the box is full; aligned left, centre or right; cut where a line passes the box. Measured in
// Helvetica's widths. Pure geometry in page space, so the page's hover and the bake that applies it place the same.
import { Helvetica } from './helvetica';
import type { Box } from './mark';
import type { RedactionOverlay } from './redaction-look';

/** One line of overlay words: its text, its baseline's left end, its width, all in points. */
export type OverlayLine = {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
};

/** (default) Rows of repeated words, as a multiple of their size. */
const OVERLAY_LINE_HEIGHT = 1.2;
/** Helvetica's units a point of size. */
const UNITS = 1000;

const widthOf = (text: string, size: number): number =>
  (Array.from(text).reduce(
    (sum, character) => sum + Helvetica.width(character.codePointAt(0)!),
    0,
  ) *
    size) /
  UNITS;

/** The longest start of `text` that fits `room`, by whole characters. */
function fitted(text: string, size: number, room: number): string {
  const characters = Array.from(text);
  let width = 0;
  let count = 0;
  for (const character of characters) {
    width += (Helvetica.width(character.codePointAt(0)!) * size) / UNITS;
    if (width > room) break;
    count += 1;
  }
  return characters.slice(0, count).join('');
}

/** `words` repeated, a space between, as far as fits `room`; at least the words once, cut. */
function repeated(words: string, size: number, room: number): string {
  let line = words;
  while (widthOf(`${line} ${words}`, size) <= room) line = `${line} ${words}`;
  return fitted(line, size, room);
}

/** A line of `text` at baseline `y` in `box`, set from the side `align` names. */
function aligned(
  text: string,
  size: number,
  y: number,
  [left, , right]: Box,
  align: RedactionOverlay['align'],
): OverlayLine {
  const width = widthOf(text, size);
  const x =
    align === 'left' ? left : align === 'right' ? right - width : (left + right - width) / 2;
  return { text, x, y, width };
}

export const RedactionOverlayLayout = {
  /** The overlay's lines in `box`; none where not one character fits it, across or up. */
  place: (box: Box, overlay: RedactionOverlay): readonly OverlayLine[] => {
    const [left, bottom, right, top] = box;
    const { size } = overlay;
    const room = right - left;
    const ascent = (Helvetica.ascent * size) / UNITS;
    const descent = (Helvetica.descent * size) / UNITS;
    if (top - bottom < ascent + descent) return [];
    if (!overlay.repeat) {
      const text = fitted(overlay.words, size, room);
      if (!text) return [];
      // Centred up and down: the middle of its ascent and descent at the box's middle.
      const y = (bottom + top) / 2 - (ascent - descent) / 2;
      return [aligned(text, size, y, box, overlay.align)];
    }
    const text = repeated(overlay.words, size, room);
    if (!text) return [];
    const step = size * OVERLAY_LINE_HEIGHT;
    const first = top - ascent;
    const rows = Math.floor((first - (bottom + descent)) / step) + 1;
    return Array.from({ length: Math.max(rows, 0) }, (_, row) =>
      aligned(text, size, first - row * step, box, overlay.align),
    );
  },
} as const;
