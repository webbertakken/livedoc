// The laid-out summaries' look (docs/specs/035-pdf-documents/comments.md "Summary", document-tools.md "The report"):
// A4 portrait, set in the mark faces (Noto Sans for Latin, each other script in its own face), measured by the very
// typesetter that writes it, so each line is drawn as wide as it was measured; wrapped at spaces, a word longer than a
// line broken; a heading kept with what follows it, and a bookmark. The comments summary and Compare's report share it.
import { MarkFaces, type MarkRun } from '../mark-faces';
import type {
  LaidOutFace,
  LaidOutHeading,
  LaidOutItem,
  LaidOutPage,
  LaidOutRole,
  LaidOutTag,
} from './laid-out-pages';
import { loadTypesetter, type MarkFaceSource, type Typesetter } from './typesetter';

/** (default) A4 portrait, in points. */
export const SUMMARY_PAGE = { width: 595.28, height: 841.89 } as const;
/** (default) The margin on every side, in points. */
export const SUMMARY_MARGIN_PT = 56;
/** (default) Each part's size in points; a comment's words at 11. */
export const SUMMARY_SIZES = {
  title: 16,
  count: 10,
  heading: 13,
  head: 11,
  byline: 9.5,
  words: 11,
} as const;
/** (default) A line's height as a share of its size. */
export const SUMMARY_LINE_HEIGHT = 1.35;
/** A heading keeps this many lines of what follows it on its sheet. */
const KEPT_WITH_HEADING = 2;

export const SUMMARY_INK = '#202124';
export const SUMMARY_QUIET = '#5f6368';
export const SUMMARY_REGULAR = 'summary';
export const SUMMARY_BOLD = 'summary-bold';

/** The faces a summary is set in, by id. */
export const SUMMARY_FACES: readonly LaidOutFace[] = [
  { id: SUMMARY_REGULAR, files: [] },
  { id: SUMMARY_BOLD, files: [], bold: true },
];

/** A part of a summary before it is set: a run of lines in one style, one tagged element. */
export type SummaryPart = {
  readonly role: LaidOutRole;
  readonly lines: readonly string[];
  readonly size: number;
  readonly bold: boolean;
  readonly colour: string;
  readonly indent: number;
  readonly gap: number;
  /** A heading: a bookmark, and kept with what follows it. */
  readonly heading?: true;
};

/** A part's look: its size, weight and colour, not set in. */
export const summaryStyle = (size: number, bold: boolean, colour = SUMMARY_INK) => ({
  size,
  bold,
  colour,
  indent: 0,
});

const runsOf = (text: string, bold: boolean): readonly MarkRun[] => MarkFaces.runs({ text, bold });

/** How wide `text` is set at `size`, by the typesetter that writes it. */
function measurer(typesetter: Typesetter) {
  const known = new Map<string, number>();
  return (text: string, size: number, bold: boolean): number => {
    const key = `${bold ? 'b' : 'r'}${text}`;
    let width = known.get(key);
    if (width === undefined) {
      width = runsOf(text, bold)
        .flatMap(typesetter.split)
        .reduce((sum, run) => sum + typesetter.shape(run, false).width, 0);
      known.set(key, width);
    }
    return (width * size) / 1000;
  };
}

export type SummaryMeasure = ReturnType<typeof measurer>;

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** A word wider than `room` cut into pieces that fit, a grapheme at least each. */
function broken(word: string, room: number, fits: (text: string) => number): string[] {
  const pieces: string[] = [];
  let piece = '';
  for (const { segment } of graphemes.segment(word)) {
    if (piece !== '' && fits(piece + segment) > room) {
      pieces.push(piece);
      piece = '';
    }
    piece += segment;
  }
  pieces.push(piece);
  return pieces;
}

/** A line of words wrapped to `room`: at spaces, a word longer than a line broken. An empty line stays one. */
export function wrapped(line: string, room: number, width: (text: string) => number): string[] {
  const out: string[] = [];
  let current = '';
  for (const word of line.split(/ +/).filter((each) => each !== '')) {
    const tried = current === '' ? word : `${current} ${word}`;
    if (width(tried) <= room) {
      current = tried;
      continue;
    }
    if (current !== '') out.push(current);
    current = '';
    for (const piece of width(word) > room ? broken(word, room, width) : [word]) {
      if (current !== '') out.push(current);
      current = piece;
    }
  }
  out.push(current);
  return out;
}

export const RIGHT_TO_LEFT =
  /^[^\p{L}]*[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u;

export type SummaryLaid = {
  readonly pages: LaidOutPage[];
  readonly tags: LaidOutTag[];
  readonly outline: LaidOutHeading[];
};

/** The parts set on A4 sheets, each line a text item, each part a tagged element. */
export function laidOutSummary(
  parts: readonly SummaryPart[],
  measure: SummaryMeasure,
): SummaryLaid {
  const { width, height } = SUMMARY_PAGE;
  const bottom = height - SUMMARY_MARGIN_PT;
  const pages: LaidOutItem[][] = [[]];
  const tags: LaidOutTag[] = [];
  const outline: LaidOutHeading[] = [];
  let y = SUMMARY_MARGIN_PT;
  const sheet = () => pages.length - 1;
  const newSheet = () => {
    pages.push([]);
    y = SUMMARY_MARGIN_PT;
  };
  const setLines = (part: SummaryPart) => {
    const room = width - 2 * SUMMARY_MARGIN_PT - part.indent;
    const fits = (text: string) => measure(text, part.size, part.bold);
    return part.lines.flatMap((line) => wrapped(line, room, fits));
  };
  const set = parts.map(setLines);
  const lineHeight = (part: SummaryPart) => part.size * SUMMARY_LINE_HEIGHT;

  parts.forEach((part, at) => {
    const lines = set[at]!;
    const step = lineHeight(part);
    // What must fit before a sheet ends: the part's first line; a page heading's lines and the lines it keeps.
    const next = parts[at + 1];
    const kept =
      part.heading && next
        ? Math.min(KEPT_WITH_HEADING, set[at + 1]!.length) * lineHeight(next) + next.gap
        : 0;
    const needed = part.heading ? step * lines.length + kept : step;
    if (y > SUMMARY_MARGIN_PT) {
      if (y + part.gap + needed > bottom) newSheet();
      else y += part.gap;
    }
    const kids: LaidOutTag['kids'][number][] = [];
    for (const line of lines) {
      if (y + step > bottom) newSheet();
      if (part.heading && kids.length === 0)
        outline.push({ title: part.lines[0]!, level: 1, page: sheet(), top: y });
      const drawn = measure(line, part.size, part.bold);
      const rtl = RIGHT_TO_LEFT.test(line);
      const items = pages[sheet()]!;
      items.push({
        kind: 'text',
        x: rtl ? width - SUMMARY_MARGIN_PT - drawn : SUMMARY_MARGIN_PT + part.indent,
        baseline: y + part.size,
        width: drawn,
        text: line,
        face: part.bold ? SUMMARY_BOLD : SUMMARY_REGULAR,
        size: part.size,
        colour: part.colour,
        ...(rtl ? { rtl: true } : {}),
      });
      kids.push({ item: [sheet(), items.length - 1] });
      y += step;
    }
    tags.push({ role: part.role, kids });
  });
  return { pages: pages.map((items) => ({ ...SUMMARY_PAGE, items })), tags, outline };
}

/**
 * The typesetter for `parts` and every other line `more` names (its words and weight), loaded from `source`, and the
 * measure it sets lines by; null where the mark faces or the shaper do not load.
 */
export async function loadSummaryMeasure(
  parts: readonly SummaryPart[],
  source: MarkFaceSource,
  more: readonly { readonly text: string; readonly bold: boolean }[] = [],
): Promise<SummaryMeasure | null> {
  const runs = [
    ...parts.flatMap((part) => part.lines.map((line) => ({ text: line, bold: part.bold }))),
    ...more,
  ].flatMap(({ text, bold }) => runsOf(text.replace(/ +/g, ' '), bold));
  const loaded = await loadTypesetter(runs, source);
  return loaded.ok ? measurer(loaded.typesetter) : null;
}
