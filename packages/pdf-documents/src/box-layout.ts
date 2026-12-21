// A text box laid out again as it is typed in (docs/specs/035-pdf-documents/editing-text.md "Typing": reflow and line
// breaking; "Formatting"): its characters broken into lines within its width, each placed by its alignment, its first
// line indented, every line the box's leading below the last, further where its text grew past the box's size or its
// format sets a line spacing, and paragraph spacing between paragraphs; and the caret's and the selection's places in
// it. Everything is in the box's direction's frame. Pure: numbers only.
import { PDF_TEXT_SINGLE_LEADING, type TextBoxShape } from './text-box-shape';
import type { BoxFormat } from './text-format';
import type { PagePoint } from './engine-contract';
import { BoxList } from './box-lists';

/** One character as it is set: how far it moves the pen, at what size; a UTF-16 unit each, a pair's second moving 0. */
export type SetCharacter = { readonly advance: number; readonly size: number };

export type LaidLine = {
  /** Its first character's index, and the index after its last: a line break and spaces at its end included. */
  readonly start: number;
  readonly end: number;
  readonly baseline: number;
  /** Its largest size. */
  readonly size: number;
  /** Each character's left edge, and the edge after its last: `end - start + 1` of them. */
  readonly x: readonly number[];
};

export type BoxLayout = {
  readonly angle: number;
  readonly lines: readonly LaidLine[];
};

/** Where the caret stands: its line, and its place on the line's baseline. */
export type Caret = {
  readonly line: number;
  readonly x: number;
  readonly baseline: number;
  readonly size: number;
};

/** A box's extent in its frame. */
export type BoxBounds = {
  readonly left: number;
  readonly right: number;
  readonly bottom: number;
  readonly top: number;
};

/** (default) How far a line reaches above and below its baseline, in ems of its size: a Latin face's usual. */
export const PDF_TEXT_ASCENT_EM = 0.8;
export const PDF_TEXT_DESCENT_EM = 0.2;

const BREAK = '\n';
const TAB = '\t';
const isSpace = (character: string | undefined) => character === ' ' || character === TAB;

/** A character the layout places but nothing draws: a line break, or a tab (editing-text.md "Lists"). */
export const drawsNothing = (character: string | undefined): boolean =>
  character === BREAK || character === TAB;

/** A line's characters, and how far in from the box's left edge it starts. */
type Range = { readonly start: number; readonly end: number; readonly base: number };

/** How far character `at` moves a pen `pen` from the box's left edge: a tab to the next stop ("Lists"). */
const advancer =
  (text: string, glyphs: readonly SetCharacter[], shape: TextBoxShape) =>
  (at: number, pen: number): number =>
    text[at] === TAB ? BoxList.tabStop(pen, shape.size) - pen : glyphs[at]!.advance;

/**
 * Where each line of `text` ends, set in `width`: the first `indent` in, a list item's lines after its first in as far
 * as its text after the marker (editing-text.md "Lists").
 */
function breaks(text: string, glyphs: readonly SetCharacter[], shape: TextBoxShape): Range[] {
  const advance = advancer(text, glyphs, shape);
  const hangs = BoxList.hangs(text);
  const lines: Range[] = [];
  let start = 0;
  // The hanging indent of the paragraph the line is in, once its marker is set.
  let hang = 0;
  while (start < text.length || lines.length === 0) {
    const opens = start === 0 || text[start - 1] === BREAK;
    if (opens) hang = 0;
    const base = lines.length === 0 ? shape.indent : opens ? 0 : hang;
    const marker = opens ? hangs.get(start) : undefined;
    const room = shape.width - base;
    let used = 0;
    let lastBreak = -1;
    let at = start;
    let end = text.length;
    for (; at < text.length; at += 1) {
      if (at === marker) hang = base + used;
      const character = text[at];
      if (character === BREAK) {
        end = at + 1;
        break;
      }
      if (isSpace(character)) {
        used += advance(at, base + used);
        lastBreak = at + 1;
        continue;
      }
      // A space's width counts only once a word follows it: a line's last spaces hang.
      const ink = used + advance(at, base + used);
      if (ink > room + 1e-6 && at > start) {
        end = lastBreak > start ? lastBreak : at;
        break;
      }
      used = ink;
    }
    if (at === text.length) end = text.length;
    // Spaces after a soft break belong to the line they end.
    while (end < text.length && isSpace(text[end])) end += 1;
    lines.push({ start, end, base });
    if (end === text.length && text[end - 1] !== BREAK) break;
    start = end;
    if (start === text.length) {
      lines.push({ start, end: start, base: 0 });
      break;
    }
  }
  return lines;
}

/** The index after a line's last visible character: its ending spaces and line break left out. */
function inkEnd(text: string, start: number, end: number): number {
  let at = end;
  while (at > start && (isSpace(text[at - 1]) || text[at - 1] === BREAK)) at -= 1;
  return at;
}

/** The last index on a line a caret may stand at: its visible end, or the box's end on its last line. */
function lastIndex(line: LaidLine, text: string): number {
  return line.end === text.length && text[line.end - 1] !== BREAK
    ? line.end
    : inkEnd(text, line.start, line.end);
}

/**
 * Each line's baseline: the first lowered from the box's top by as much as its text grew past the box's size; each
 * next one the leading below the last, scaled by the larger of the two lines' sizes past the box's, or the format's
 * multiple of single at that size; paragraph spacing added after a line break.
 */
function baselines(
  lines: readonly { size: number; broken: boolean }[],
  shape: TextBoxShape,
  format: BoxFormat | undefined,
): number[] {
  const out: number[] = [];
  lines.forEach((line, at) => {
    if (at === 0) {
      out.push(shape.firstBaseline - PDF_TEXT_ASCENT_EM * Math.max(0, line.size - shape.size));
      return;
    }
    const last = lines[at - 1]!;
    const size = Math.max(line.size, last.size);
    const step = format?.lineSpacing
      ? format.lineSpacing * PDF_TEXT_SINGLE_LEADING * size
      : shape.leading * Math.max(1, size / shape.size);
    const between = last.broken ? (format?.after ?? 0) + (format?.before ?? 0) : 0;
    out.push(out[at - 1]! - step - between);
  });
  return out;
}

export const BoxLayout = {
  /** `text` set in `shape`, each character as `glyphs` says, as the box's `format` changes it. */
  lay: (
    text: string,
    glyphs: readonly SetCharacter[],
    measured: TextBoxShape,
    format?: BoxFormat,
  ): BoxLayout => {
    const shape = format?.align ? { ...measured, align: format.align } : measured;
    const advance = advancer(text, glyphs, shape);
    const ranges = breaks(text, glyphs, shape);
    const laid = ranges.map(({ start, end, base }) => {
      const room = shape.width - base;
      const ink = inkEnd(text, start, end);
      // Each character's left edge from the line's start, tabs at their stops.
      const steps: number[] = [];
      let used = 0;
      for (let at = start; at < end; at += 1) {
        steps.push(advance(at, base + used));
        used += steps.at(-1)!;
      }
      const inked = steps.slice(0, ink - start).reduce((sum, step) => sum + step, 0);
      const ended = text[end - 1] === BREAK || end === text.length;
      // A justified line stretches its spaces, never its tabs.
      const inner = [...text.slice(start, ink)].filter((character) => character === ' ').length;
      const stretch =
        shape.align === 'justified' && !ended && inner > 0 ? (room - inked) / inner : 0;
      const offset =
        shape.align === 'right' ? room - inked : shape.align === 'centre' ? (room - inked) / 2 : 0;
      const x: number[] = [];
      let pen = shape.left + base + Math.max(0, offset);
      for (let at = start; at < end; at += 1) {
        x.push(pen);
        pen += steps[at - start]! + (at < ink && text[at] === ' ' ? stretch : 0);
      }
      x.push(pen);
      const sizes = glyphs.slice(start, Math.max(end, start + 1)).map((glyph) => glyph.size);
      const size = Math.max(...sizes, glyphs[start - 1]?.size ?? 0) || shape.size;
      return { start, end, size, x, broken: text[end - 1] === BREAK };
    });
    const placed = baselines(laid, shape, format);
    const lines = laid.map(({ start, end, size, x }, at): LaidLine => ({
      start,
      end,
      baseline: placed[at]!,
      size,
      x,
    }));
    return { angle: shape.angle, lines };
  },

  /** Where the caret stands before character `index`: a soft break's index on the line it starts. */
  caretOf: (layout: BoxLayout, index: number): Caret => {
    const { lines } = layout;
    const line = Math.max(
      0,
      lines.findIndex((each, at) => index < each.end || at === lines.length - 1),
    );
    const laid = lines[line]!;
    const at = Math.min(Math.max(index, laid.start), laid.end) - laid.start;
    return { line, x: laid.x[at]!, baseline: laid.baseline, size: laid.size };
  },

  /** The index a point in the box's frame is nearest, its line the one whose band it is in or nearest. */
  indexAt: (layout: BoxLayout, text: string, { x, y }: PagePoint): number => {
    const distance = (line: LaidLine) => {
      const top = line.baseline + PDF_TEXT_ASCENT_EM * line.size;
      const bottom = line.baseline - PDF_TEXT_DESCENT_EM * line.size;
      return y > top ? y - top : y < bottom ? bottom - y : 0;
    };
    const line = layout.lines.reduce((best, each) =>
      distance(each) < distance(best) ? each : best,
    );
    return BoxLayout.indexOnLine(line, text, x);
  },

  /** The index on a line nearest `x`, never past its last visible character but at the box's end. */
  indexOnLine: (line: LaidLine, text: string, x: number): number => {
    const last = lastIndex(line, text);
    let best = line.start;
    for (let at = line.start; at <= last; at += 1)
      if (Math.abs(line.x[at - line.start]! - x) < Math.abs(line.x[best - line.start]! - x))
        best = at;
    return best;
  },

  /** The index a line up (`-1`) or down (`1`) from `index`, at its place; the box's start or end past the first or last. */
  vertical: (layout: BoxLayout, text: string, index: number, step: -1 | 1): number => {
    const caret = BoxLayout.caretOf(layout, index);
    const line = layout.lines[caret.line + step];
    if (!line) return step < 0 ? 0 : text.length;
    return BoxLayout.indexOnLine(line, text, caret.x);
  },

  /** The start and the visible end of the line the caret at `index` stands on: Home and End. */
  lineEdges: (layout: BoxLayout, text: string, index: number): readonly [number, number] => {
    const line = layout.lines[BoxLayout.caretOf(layout, index).line]!;
    return [line.start, lastIndex(line, text)];
  },

  /** The selection `from` to `to` as a band a line, each `[left, right, bottom, top]`. */
  selection: (
    layout: BoxLayout,
    text: string,
    from: number,
    to: number,
  ): [number, number, number, number][] =>
    layout.lines.flatMap((line) => {
      const start = Math.max(from, line.start);
      const end = Math.min(to, inkEnd(text, line.start, line.end), line.end);
      if (start >= end) return [];
      return [
        [
          line.x[start - line.start]!,
          line.x[end - line.start]!,
          line.baseline - PDF_TEXT_DESCENT_EM * line.size,
          line.baseline + PDF_TEXT_ASCENT_EM * line.size,
        ],
      ];
    }),

  /** The box's extent as laid out: its width, and its lines' height. */
  /**
   * How wide its widest line is set, from its first character's left edge to its last's right, the breaks and spaces
   * that end it left out: `text` is the box's characters, as laid out.
   */
  widest: (layout: BoxLayout, text: string): number =>
    Math.max(
      0,
      ...layout.lines.map(({ start, end, x }) => {
        const shown = text.slice(start, end).trimEnd().length;
        return shown === 0 ? 0 : (x[shown] ?? 0) - (x[0] ?? 0);
      }),
    ),
  bounds: (layout: BoxLayout, shape: TextBoxShape): BoxBounds => {
    const first = layout.lines[0]!;
    const last = layout.lines.at(-1)!;
    return {
      left: shape.left,
      right: shape.left + shape.width,
      bottom: last.baseline - PDF_TEXT_DESCENT_EM * last.size,
      top: first.baseline + PDF_TEXT_ASCENT_EM * first.size,
    };
  },
} as const;
