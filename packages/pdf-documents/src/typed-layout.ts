// How a Text's or a Callout's words sit in their box (docs/specs/035-pdf-documents/marks.md "Making a mark": The words
// wrap; Its writing direction; Text's and Callout's first look; A Callout's line): lines broken greedily at the box's
// width, measured in the faces that set them (Helvetica, or a chosen font and the mark faces: "Words in every script"), each
// paragraph set from its own side. Pure, so the surface's overlay, the canvas
// pictures and the appearance a bake writes set one mark's words the same way.
import type { PagePoint } from './engine-contract';
import { Helvetica } from './helvetica';
import type { MarkFaceRegion } from './mark-face-families';
import { MarkFaces, type MarkFaceSet } from './mark-faces';
import { PDF_CALLOUT_KNEE_PT, PDF_FILL_BOX_MAX_PT, PDF_TEXT_PADDING_PT } from './limits';
import type { Box, CalloutLine, TextAlign, TextBoxMark, TypedMark } from './mark';

/** (default) Lines are this many times the size apart (marks.md "Text's and Callout's first look"). */
export const TYPED_LINE_HEIGHT = 1.2;
/** A line's baseline below its top, in sizes: Helvetica's letters centred in the line's height. */
const BASELINE =
  (TYPED_LINE_HEIGHT - (Helvetica.ascent + Helvetica.descent) / 1000) / 2 + Helvetica.ascent / 1000;

export type TypedLine = {
  readonly text: string;
  /** How wide it is set, in points. */
  readonly width: number;
  /** Whether its paragraph reads right to left. */
  readonly rtl: boolean;
};

/** A line placed on the page: its baseline's start, the left end of the line however it reads. */
export type PlacedLine = TypedLine & { readonly x: number; readonly y: number };

// A paragraph reads right to left where its first letter with a direction does: Hebrew, Arabic, Syriac, Thaana, N'Ko
// and their presentation forms.
const LETTER = /\p{L}/u;
const RIGHT_TO_LEFT = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/u;
const readsRightToLeft = (paragraph: string): boolean => {
  const first = Array.from(paragraph).find((character) => LETTER.test(character));
  return first !== undefined && RIGHT_TO_LEFT.test(first);
};

/** What a mark's words are set in: its faces, the region of its Chinese, Japanese or Korean, and its chosen font. */
type Setting = {
  readonly faces: MarkFaceSet;
  readonly region: MarkFaceRegion;
  readonly font: string | undefined;
};

/** How wide words are set at a size in a mark's faces, in points. */
const widthOf = (text: string, size: number, { faces, region, font }: Setting): number =>
  (faces === 'helvetica'
    ? Array.from(text).reduce(
        (sum, character) => sum + Helvetica.width(character.codePointAt(0)!),
        0,
      )
    : MarkFaces.width({ text, bold: false, region, font })) *
  (size / 1000);

/** A mark's words as they are set: composed (Unicode NFC), each paragraph apart. */
const paragraphsOf = (words: string): string[] =>
  words.normalize('NFC').replace(/\r\n?/g, '\n').split('\n');

/** What a mark's words are set in, in its chosen font if any. */
const settingOf = (paragraphs: readonly string[], font: string | undefined): Setting => {
  const lines = paragraphs.map((text) => ({ text, bold: false }));
  return { faces: MarkFaces.setOf(lines, font), region: MarkFaces.regionOf(lines), font };
};

/** A word wider than `room` broken where it meets the side: each piece as many characters as fit, one at the least. */
function pieces(word: string, size: number, room: number, setting: Setting): string[] {
  const all: string[] = [];
  let piece = '';
  for (const character of Array.from(word)) {
    if (piece !== '' && widthOf(piece + character, size, setting) > room) {
      all.push(piece);
      piece = '';
    }
    piece += character;
  }
  return [...all, piece];
}

/** A paragraph's lines, broken greedily at the spaces, a word too wide broken itself. */
function wrap(paragraph: string, size: number, room: number, setting: Setting): string[] {
  // A paragraph has a word at the least, if only an empty one.
  const [first, ...rest] = paragraph.split(' ');
  const lines = pieces(first!, size, room, setting);
  for (const word of rest) {
    const joined = `${lines.at(-1)!} ${word}`;
    if (widthOf(joined, size, setting) <= room) lines[lines.length - 1] = joined;
    else lines.push(...pieces(word, size, room, setting));
  }
  return lines;
}

/** Each paragraph's lines in a box `width` points wide, at `size` points, in `font`, and what they are set in. */
function paragraphLines(
  words: string,
  size: number,
  width: number,
  font: string | undefined,
): { readonly paragraphs: readonly (readonly TypedLine[])[]; readonly setting: Setting } {
  const room = width - 2 * PDF_TEXT_PADDING_PT;
  const texts = paragraphsOf(words);
  const setting = settingOf(texts, font);
  const paragraphs = texts.map((paragraph) => {
    const rtl = readsRightToLeft(paragraph);
    return wrap(paragraph, size, room, setting).map((text) => ({
      text,
      width: widthOf(text, size, setting),
      rtl,
    }));
  });
  return { paragraphs, setting };
}

/** Where a line starts across its box, as its alignment sets it; absent, from its own side. */
function startOf(
  line: TypedLine,
  left: number,
  right: number,
  align: TextAlign | undefined,
): number {
  const side = align === 'left' || align === 'right' ? align : line.rtl ? 'right' : 'left';
  if (align === 'centre') return (left + right - line.width) / 2;
  return side === 'left' ? left + PDF_TEXT_PADDING_PT : right - PDF_TEXT_PADDING_PT - line.width;
}

/** A line stretched to the padding on both sides: a piece a word, the room left shared between them, its first word
 *  at the side it reads from; null for a line of one word. */
function stretched(
  line: TypedLine,
  left: number,
  right: number,
  size: number,
  setting: Setting,
): Omit<PlacedLine, 'y'>[] | null {
  const words = line.text.split(' ').filter((word) => word !== '');
  if (words.length < 2) return null;
  const pieces = words.map((text) => ({
    text,
    width: widthOf(text, size, setting),
    rtl: line.rtl,
  }));
  const room = right - left - 2 * PDF_TEXT_PADDING_PT;
  const gap = (room - pieces.reduce((sum, piece) => sum + piece.width, 0)) / (pieces.length - 1);
  let across = 0;
  return pieces.map((piece) => {
    const from = across;
    across += piece.width + gap;
    return {
      ...piece,
      x: line.rtl
        ? right - PDF_TEXT_PADDING_PT - from - piece.width
        : left + PDF_TEXT_PADDING_PT + from,
    };
  });
}

/** A paragraph's letters, a space one of them (fields.md "Comb spacing"). */
const lettersOf = (paragraph: string): string[] => Array.from(paragraph);

/** How many cells a combed Text's words take: its longest paragraph's letters, one at the least. */
const cellsOf = (words: string): number =>
  Math.max(1, ...paragraphsOf(words).map((paragraph) => lettersOf(paragraph).length));

/** A combed Text's lines: a paragraph a line, a piece a letter centred in its cell, the cells from its reading side. */
function combLines(
  words: string,
  size: number,
  font: string | undefined,
  comb: number,
  [left, , right, top]: Box,
): PlacedLine[] {
  const texts = paragraphsOf(words);
  const setting = settingOf(texts, font);
  return texts.flatMap((paragraph, at) => {
    const y = top - PDF_TEXT_PADDING_PT - (at * TYPED_LINE_HEIGHT + BASELINE) * size;
    const rtl = readsRightToLeft(paragraph);
    return lettersOf(paragraph).map((text, cell) => {
      const width = widthOf(text, size, setting);
      const from = rtl ? right - (cell + 1) * comb : left + cell * comb;
      return { text, width, rtl, x: from + (comb - width) / 2, y };
    });
  });
}

export const TypedLayout = {
  /**
   * The lines words make in a box `width` points wide, at `size` points, in `font` (Helvetica where none), each
   * paragraph's direction its own.
   */
  lines: (words: string, size: number, width: number, font?: string): readonly TypedLine[] =>
    paragraphLines(words, size, width, font).paragraphs.flat(),

  /** Which way a mark's paragraphs read: every one left to right, every one right to left, or mixed. */
  direction: (words: string): 'ltr' | 'rtl' | 'mixed' => {
    const rtl = paragraphsOf(words).map(readsRightToLeft);
    if (rtl.every(Boolean)) return 'rtl';
    return rtl.some(Boolean) ? 'mixed' : 'ltr';
  },

  /** The faces a mark's words are set in, in its chosen font if any. */
  faces: (words: string, font?: string): MarkFaceSet => settingOf(paragraphsOf(words), font).faces,

  /** The region a mark's Chinese, Japanese or Korean is set in. */
  region: (words: string): MarkFaceRegion => settingOf(paragraphsOf(words), undefined).region,

  /** How high a box holds so many lines, in points. */
  height: (lines: number, size: number): number =>
    2 * PDF_TEXT_PADDING_PT + lines * TYPED_LINE_HEIGHT * size,

  /** How wide a box holds its widest line, in points. */
  width: (lines: readonly TypedLine[]): number =>
    2 * PDF_TEXT_PADDING_PT + Math.max(0, ...lines.map((line) => line.width)),

  /**
   * A mark's lines on the page, from the top of its box down, each set as its alignment says: against its own side
   * until one is chosen; a justified line but a paragraph's last as a piece a word; a combed Text's a piece a letter,
   * each centred in its cell.
   */
  place: ({
    rect,
    words,
    size,
    align,
    font,
    comb,
  }: Pick<TypedMark, 'rect' | 'words' | 'size' | 'align' | 'font'> &
    Pick<TextBoxMark, 'comb'>): readonly PlacedLine[] => {
    if (comb) return combLines(words, size, font, comb, rect);
    const [left, , right, top] = rect;
    const { paragraphs, setting } = paragraphLines(words, size, right - left, font);
    let at = -1;
    return paragraphs.flatMap((lines) =>
      lines.flatMap((line, inParagraph): PlacedLine[] => {
        at += 1;
        const y = top - PDF_TEXT_PADDING_PT - (at * TYPED_LINE_HEIGHT + BASELINE) * size;
        const last = inParagraph === lines.length - 1;
        const pieces =
          align === 'justified' && !last && stretched(line, left, right, size, setting);
        if (pieces) return pieces.map((piece) => ({ ...piece, y }));
        const own = align === 'justified' ? undefined : align;
        return [{ ...line, x: startOf(line, left, right, own), y }];
      }),
    );
  },

  /** How many lines a combed Text's words take: a paragraph a line. */
  rows: (words: string): number => paragraphsOf(words).length,

  /** How many cells a combed Text's words take: its longest paragraph's letters, one at the least. */
  cells: cellsOf,

  /**
   * A comb held so no two letters meet and no cell is wider than PDF_FILL_BOX_MAX_PT (fields.md "Comb spacing"): at
   * least the widest of the words' letters at `size` in `font`.
   */
  combHeld: (words: string, size: number, comb: number, font?: string): number => {
    const texts = paragraphsOf(words);
    const setting = settingOf(texts, font);
    const widest = Math.max(
      0,
      ...texts.flatMap(lettersOf).map((letter) => widthOf(letter, size, setting)),
    );
    return Math.min(PDF_FILL_BOX_MAX_PT, Math.max(widest, comb));
  },

  /** A Callout's line from what is meant to the middle of the box's side facing it, through a knee out from that side. */
  calloutLine: (tip: PagePoint, [left, bottom, right, top]: Box): CalloutLine => {
    const fromLeft = tip.x < (left + right) / 2;
    const side = fromLeft ? left : right;
    const middle = (bottom + top) / 2;
    const knee = fromLeft ? side - PDF_CALLOUT_KNEE_PT : side + PDF_CALLOUT_KNEE_PT;
    return [tip.x, tip.y, knee, middle, side, middle];
  },
} as const;
