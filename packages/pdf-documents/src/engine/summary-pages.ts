// A comments summary written as a PDF (docs/specs/035-pdf-documents/comments.md "Summary"): A4 portrait, set in the
// mark faces (Noto Sans for Latin, each other script in its own face), measured by the very typesetter that writes
// it, so each line is drawn as wide as it was measured; wrapped at spaces, a word longer than a line broken; a page
// heading kept with what follows it; tagged, each page heading a bookmark; written by LiveDoc's one PDF writer
// (laid-out-pages.ts). Loaded where a summary is asked for, never before.
import { MarkFaces, type MarkRun } from '../mark-faces';
import { headLine, wordLines, type CommentsSummary } from '../comments-summary';
import {
  writeLaidOutPages,
  type LaidOutHeading,
  type LaidOutItem,
  type LaidOutPage,
  type LaidOutRole,
  type LaidOutTag,
  type LaidOutWritten,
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
/** (default) How far a comment's words are set in from the byline, in points. */
const WORDS_INDENT = 12;
/** (default) The space before each kind of part, in points. */
const GAP = { count: 2, heading: 18, head: 10, byline: 4, words: 1 } as const;
/** A page heading keeps this many lines of what follows it on its sheet. */
const KEPT_WITH_HEADING = 2;

const INK = '#202124';
const QUIET = '#5f6368';
const REGULAR = 'summary';
const BOLD = 'summary-bold';

/** A part of the summary before it is set: a run of lines in one style, one tagged element. */
type Part = {
  readonly role: LaidOutRole;
  readonly lines: readonly string[];
  readonly size: number;
  readonly bold: boolean;
  readonly colour: string;
  readonly indent: number;
  readonly gap: number;
  /** A page heading: a bookmark, and kept with what follows it. */
  readonly heading?: true;
};

function partsOf(summary: CommentsSummary): Part[] {
  const style = (size: number, bold: boolean, colour = INK) => ({ size, bold, colour, indent: 0 });
  const parts: Part[] = [
    { role: 'H1', lines: [summary.title], ...style(SUMMARY_SIZES.title, true), gap: 0 },
    {
      role: 'P',
      lines: [summary.count],
      ...style(SUMMARY_SIZES.count, false, QUIET),
      gap: GAP.count,
    },
  ];
  for (const section of summary.sections) {
    parts.push({
      role: 'H2',
      lines: [section.heading],
      ...style(SUMMARY_SIZES.heading, true),
      gap: GAP.heading,
      heading: true,
    });
    for (const thread of section.threads) {
      parts.push({
        role: 'H3',
        lines: [headLine(thread)],
        ...style(SUMMARY_SIZES.head, true),
        gap: GAP.head,
      });
      for (const comment of thread.comments) {
        parts.push({
          role: 'P',
          lines: [comment.byline],
          ...style(SUMMARY_SIZES.byline, false, QUIET),
          gap: GAP.byline,
        });
        const words = wordLines(comment.words);
        if (words.length > 0)
          parts.push({
            role: 'P',
            lines: words,
            ...style(SUMMARY_SIZES.words, false),
            indent: WORDS_INDENT,
            gap: GAP.words,
          });
      }
    }
  }
  return parts;
}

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

type Measure = ReturnType<typeof measurer>;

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

const RIGHT_TO_LEFT =
  /^[^\p{L}]*[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u;

type Laid = {
  readonly pages: LaidOutPage[];
  readonly tags: LaidOutTag[];
  readonly outline: LaidOutHeading[];
};

/** The parts set on A4 sheets, each line a text item, each part a tagged element. */
function laidOut(parts: readonly Part[], measure: Measure): Laid {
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
  const setLines = (part: Part) => {
    const room = width - 2 * SUMMARY_MARGIN_PT - part.indent;
    const fits = (text: string) => measure(text, part.size, part.bold);
    return part.lines.flatMap((line) => wrapped(line, room, fits));
  };
  const set = parts.map(setLines);
  const lineHeight = (part: Part) => part.size * SUMMARY_LINE_HEIGHT;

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
        face: part.bold ? BOLD : REGULAR,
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
 * The summary as a PDF made `at`; `source` answers the mark faces' files, as a bake's source does. Refused where the
 * mark faces or the shaper do not load (`face`).
 */
export async function writeCommentsSummary(
  summary: CommentsSummary,
  source: MarkFaceSource,
  at: Date = new Date(),
): Promise<LaidOutWritten> {
  const parts = partsOf(summary);
  const runs = parts.flatMap((part) =>
    part.lines.flatMap((line) => runsOf(line.replace(/ +/g, ' '), part.bold)),
  );
  const loaded = await loadTypesetter(runs, source);
  if (!loaded.ok) return { ok: false, refusal: 'face' };
  const laid = laidOut(parts, measurer(loaded.typesetter));
  return writeLaidOutPages(
    {
      title: summary.title,
      created: at,
      faces: [
        { id: REGULAR, files: [] },
        { id: BOLD, files: [], bold: true },
      ],
      pages: laid.pages,
      outline: laid.outline,
      tags: [{ role: 'Sect', kids: laid.tags }],
    },
    source,
  );
}

export { fetchMarkFace } from './fetch-mark-face';
