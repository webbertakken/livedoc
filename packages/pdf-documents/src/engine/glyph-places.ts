// Where each glyph of a text stands, by the widths its font gives and the spacing it is set in (ISO 32000-2, 9.2.4 and
// 9.4.4), for a text of which only some glyphs show (docs/specs/035-pdf-documents/redaction-and-protection.md "What
// each row reads and removes"). A font whose codes or widths are not plain to read answers nothing: its texts are taken
// whole or not at all.
import {
  measureText,
  PdfArray,
  PdfDict,
  PdfNumber,
  StandardFonts,
  type PDF,
  type PdfObject,
} from '@libpdf/core';
import type { PageMatrix } from '../engine-contract';
import type { Box } from '../mark';
import { boundsUnder } from '../redaction-boxes';
import { shownBy, type GlyphShown, type GlyphsShown } from './drawn-operations';
import type { Content } from './page-leaves';
import { entriesOf } from './kept-resources';
import { resolved } from './page-content';

/** How a font reads what it is shown: how many bytes a code, and each code's width in thousandths of its size. */
type Codes = { readonly bytes: 1 | 2; readonly width: (code: number) => number | null };

const THOUSAND = 1000;
const SPACE = 0x20;
/** What a glyph may reach above and below its line, by its size. */
const RISE = 1;
const DROP = -0.3;
const PRINTED = { from: 0x20, to: 0x7e } as const;

/** The fonts every reader has, whose widths a file need not give. */
type StandardName = (typeof StandardFonts)[keyof typeof StandardFonts];
const SYMBOLS: ReadonlySet<string> = new Set([StandardFonts.Symbol, StandardFonts.ZapfDingbats]);
const isStandard = (name: string): name is StandardName =>
  !SYMBOLS.has(name) && Object.values<string>(StandardFonts).includes(name);

const numberOf = (value: PdfObject | undefined): number | null =>
  value instanceof PdfNumber ? value.value : null;

/** ISO 32000-2, 9.7.4.3: widths by code, `c [w w …]` or `first last w`. */
function composedWidths(pdf: PDF, font: PdfDict): Map<number, number> {
  const widths = new Map<number, number>();
  const list = resolved(pdf, font.get('W'));
  const items = list instanceof PdfArray ? list.toArray().map((each) => resolved(pdf, each)) : [];
  for (let at = 0; at < items.length;) {
    const first = numberOf(items[at]);
    const next = items[at + 1];
    if (first === null) break;
    if (next instanceof PdfArray) {
      next.toArray().forEach((each, step) => {
        const width = numberOf(resolved(pdf, each));
        if (width !== null) widths.set(first + step, width);
      });
      at += 2;
      continue;
    }
    const last = numberOf(next);
    const width = numberOf(items[at + 2]);
    if (last === null || width === null || last - first > 0xffff) break;
    for (let code = first; code <= last; code += 1) widths.set(code, width);
    at += 3;
  }
  return widths;
}

/** How `font` reads its codes; null where that is not plain. */
function codesOf(pdf: PDF, font: PdfDict): Codes | null {
  const subtype = font.getName('Subtype')?.value;
  if (subtype === 'Type0') {
    // The codes are the characters' own numbers, or this does not say how far each carries.
    if (font.getName('Encoding')?.value !== 'Identity-H') return null;
    const kids = resolved(pdf, font.get('DescendantFonts'));
    const kid = kids instanceof PdfArray ? resolved(pdf, kids.at(0)) : undefined;
    if (!(kid instanceof PdfDict)) return null;
    const widths = composedWidths(pdf, kid);
    const other = numberOf(resolved(pdf, kid.get('DW'))) ?? THOUSAND;
    return { bytes: 2, width: (code) => widths.get(code) ?? other };
  }
  const list = resolved(pdf, font.get('Widths'));
  const first = numberOf(resolved(pdf, font.get('FirstChar')));
  if (list instanceof PdfArray && first !== null) {
    const matrix = resolved(pdf, font.get('FontMatrix'));
    const unit =
      subtype === 'Type3' && matrix instanceof PdfArray
        ? (numberOf(resolved(pdf, matrix.at(0))) ?? 0) * THOUSAND
        : 1;
    const descriptor = resolved(pdf, font.get('FontDescriptor'));
    const missing =
      descriptor instanceof PdfDict
        ? numberOf(resolved(pdf, descriptor.get('MissingWidth')))
        : null;
    return {
      bytes: 1,
      width: (code) => (numberOf(resolved(pdf, list.at(code - first))) ?? missing ?? 0) * unit,
    };
  }
  const name = font.getName('BaseFont')?.value ?? '';
  if (!isStandard(name)) return null;
  return {
    bytes: 1,
    width: (code) =>
      code >= PRINTED.from && code <= PRINTED.to
        ? measureText(String.fromCharCode(code), name, THOUSAND)
        : null,
  };
}

/** How a text shows its glyphs; null where its font does not say plainly. */
export function glyphsShownBy(
  pdf: PDF,
  { drawn, resources }: Pick<Content, 'drawn' | 'resources'>,
  at: number,
): GlyphsShown | null {
  const text = drawn[at]!;
  const { setting } = text;
  if (!setting?.font || setting.size === 0) return null;
  const font = resolved(pdf, entriesOf(pdf, resources, 'Font')?.get(setting.font));
  const codes = font instanceof PdfDict ? codesOf(pdf, font) : null;
  if (!codes) return null;
  const items: (GlyphShown | number)[] = [];
  for (const shown of shownBy(text)) {
    if (typeof shown === 'number') {
      items.push(shown);
      continue;
    }
    if (shown.length % codes.bytes !== 0) return null;
    for (let from = 0; from < shown.length; from += codes.bytes) {
      const code = shown.slice(from, from + codes.bytes);
      const width = codes.width(code.reduce((sum, byte) => sum * 256 + byte, 0));
      if (width === null) return null;
      const spacing =
        setting.character + (codes.bytes === 1 && code[0] === SPACE ? setting.word : 0);
      items.push({ code, advance: width + (spacing * THOUSAND) / setting.size });
    }
  }
  return { items };
}

/**
 * The box of each glyph a text shows, on the page, by its place in what it shows. `matrix`: from the text's own space,
 * in which it starts at nothing once it is moved to its first glyph, to the page's.
 */
export function glyphBoxes({ items }: GlyphsShown, size: number, matrix: PageMatrix): Box[] {
  const boxes: Box[] = [];
  let x = 0;
  let started = false;
  for (const item of items) {
    if (typeof item === 'number') {
      if (started) x -= (item * size) / THOUSAND;
      continue;
    }
    started = true;
    const next = x + (item.advance * size) / THOUSAND;
    boxes.push(
      boundsUnder([Math.min(x, next), DROP * size, Math.max(x, next), RISE * size], matrix),
    );
    x = next;
  }
  return boxes;
}

/**
 * How far apart two texts of a line start, as an adjustment of the later's size: each by its own matrix, from its text
 * space to its content's. Null where the later is set in no size, or lies flat.
 */
export function movedBetween(from: PageMatrix, to: PageMatrix, size: number): number | null {
  const [a, b] = to;
  const long = a * a + b * b;
  if (long === 0 || size === 0) return null;
  return (-((to[4] - from[4]) * a + (to[5] - from[5]) * b) * THOUSAND) / (long * size);
}
