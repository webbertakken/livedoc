// How a Note and a Pinned file are drawn (docs/specs/035-pdf-documents/marks.md "Kinds", "Changing a mark": a Note's
// glyph; a Pinned file's paperclip): a body in the
// Note's colour, outlined, with its glyph's lines over it in a dark ink that shows on any colour. Each glyph is drawn in
// a unit square scaled to the Note's box, y up as page space is; curves are runs of points, so the overlay, a thumbnail
// and the appearance a bake writes draw it alike. Pure geometry.
import type { PagePoint } from './engine-contract';
import type { Box, NoteGlyph, NoteMark, PinnedFileMark } from './mark';

/** Each glyph as the standard's `Name` for a `Text` (marks.md "In the file"). */
export const NOTE_FILE_NAMES = {
  comment: 'Comment',
  note: 'Note',
  help: 'Help',
  key: 'Key',
  insert: 'Insert',
  paragraph: 'Paragraph',
  'new-paragraph': 'NewParagraph',
} as const satisfies Readonly<Record<NoteGlyph, string>>;

/** (default) The ink a Note's outline and glyph are drawn in: dark slate, legible on every colour a Note takes. */
export const NOTE_INK = '#1f2937';
/** (default) A Note's lines, as a share of its side: one point at its first size of 20. */
const NOTE_LINE_SHARE = 0.05;
/** Points a quarter circle is drawn with. */
const ARC_STEPS = 6;

type Unit = readonly [number, number];

/** A run of points round a circle's arc, from `from` to `to` radians anticlockwise. */
function arc(
  cx: number,
  cy: number,
  r: number,
  from: number,
  to: number,
  steps = ARC_STEPS,
): Unit[] {
  const count = Math.max(2, Math.ceil((Math.abs(to - from) / (Math.PI / 2)) * steps));
  return Array.from({ length: count + 1 }, (_, at) => {
    const angle = from + ((to - from) * at) / count;
    return [cx + r * Math.cos(angle), cy + r * Math.sin(angle)] as const;
  });
}

/** A square of rounded corners, `r` their radius, around its edge anticlockwise. */
function rounded(left: number, bottom: number, right: number, top: number, r: number): Unit[] {
  const q = Math.PI / 2;
  return [
    ...arc(right - r, bottom + r, r, -q, 0),
    ...arc(right - r, top - r, r, 0, q),
    ...arc(left + r, top - r, r, q, 2 * q),
    ...arc(left + r, bottom + r, r, 2 * q, 3 * q),
  ];
}

/** A glyph in the unit square: its body's outline, and its lines over it. */
type GlyphArt = { readonly body: readonly Unit[]; readonly lines: readonly (readonly Unit[])[] };

const SQUARE = rounded(0.08, 0.08, 0.92, 0.92, 0.14);

const GLYPHS: Readonly<Record<NoteGlyph, GlyphArt>> = {
  // A speech bubble, its tail at the lower left, two lines of words.
  comment: {
    body: [
      ...rounded(0.06, 0.3, 0.94, 0.94, 0.14).slice(0, -ARC_STEPS - 1),
      [0.06, 0.44],
      [0.06, 0.36],
      [0.12, 0.3],
      [0.22, 0.3],
      [0.16, 0.06],
      [0.42, 0.3],
    ],
    lines: [
      [
        [0.24, 0.72],
        [0.76, 0.72],
      ],
      [
        [0.24, 0.52],
        [0.64, 0.52],
      ],
    ],
  },
  // A page, its upper right corner folded, three lines of words.
  note: {
    body: [
      [0.14, 0.06],
      [0.86, 0.06],
      [0.86, 0.7],
      [0.62, 0.94],
      [0.14, 0.94],
    ],
    lines: [
      [
        [0.62, 0.94],
        [0.62, 0.7],
        [0.86, 0.7],
      ],
      [
        [0.28, 0.52],
        [0.72, 0.52],
      ],
      [
        [0.28, 0.36],
        [0.72, 0.36],
      ],
      [
        [0.28, 0.2],
        [0.56, 0.2],
      ],
    ],
  },
  // A circle holding a question mark.
  help: {
    body: arc(0.5, 0.5, 0.44, 0, 2 * Math.PI, 8).slice(0, -1),
    lines: [
      [...arc(0.5, 0.62, 0.14, Math.PI, -Math.PI / 2, 4), [0.5, 0.48], [0.5, 0.38]],
      [
        [0.5, 0.24],
        [0.5, 0.2],
      ],
    ],
  },
  // A key: its ring at the left, its shaft and two teeth to the right.
  key: {
    body: SQUARE,
    lines: [
      arc(0.32, 0.5, 0.12, 0, 2 * Math.PI, 4),
      [
        [0.44, 0.5],
        [0.8, 0.5],
        [0.8, 0.36],
      ],
      [
        [0.66, 0.5],
        [0.66, 0.38],
      ],
    ],
  },
  // A caret, where words go in.
  insert: {
    body: SQUARE,
    lines: [
      [
        [0.24, 0.26],
        [0.5, 0.76],
        [0.76, 0.26],
      ],
    ],
  },
  // A pilcrow: its bowl, and two stems down.
  paragraph: {
    body: SQUARE,
    lines: [
      [[0.52, 0.48], ...arc(0.4, 0.62, 0.14, -Math.PI / 2, -Math.PI * 1.5, 4), [0.72, 0.76]],
      [
        [0.52, 0.76],
        [0.52, 0.22],
      ],
      [
        [0.66, 0.76],
        [0.66, 0.22],
      ],
    ],
  },
  // A triangle holding a line that turns back down and left, as a new paragraph begins.
  'new-paragraph': {
    body: [
      [0.06, 0.1],
      [0.94, 0.1],
      [0.5, 0.92],
    ],
    lines: [
      [
        [0.62, 0.52],
        [0.62, 0.3],
        [0.34, 0.3],
      ],
      [
        [0.44, 0.38],
        [0.34, 0.3],
        [0.44, 0.22],
      ],
    ],
  },
};

/** (default) A Pinned file's paperclip: one wire, round its three bends, on a Note's body. */
const PAPERCLIP: GlyphArt = {
  body: SQUARE,
  lines: [
    [
      [0.56, 0.36],
      ...arc(0.48, 0.66, 0.08, 0, Math.PI),
      ...arc(0.51, 0.3, 0.11, Math.PI, 2 * Math.PI),
      ...arc(0.48, 0.72, 0.14, 0, Math.PI),
      [0.34, 0.4],
    ],
  ],
};

/** What of a Note its drawing reads. */
export type NoteShape = Pick<NoteMark, 'kind' | 'rect' | 'glyph' | 'colour'>;

/** A Note's drawing in page space: its body filled in its colour, then its outline and glyph in the ink. */
export function noteDrawing({ rect, glyph, colour }: NoteShape): GlyphDrawing {
  return glyphDrawing(rect, GLYPHS[glyph ?? 'comment'], colour);
}

/** What of a Pinned file its drawing reads. */
export type PinnedShape = Pick<PinnedFileMark, 'kind' | 'rect' | 'colour'>;

/** A Pinned file's drawing in page space: a Note's body in its colour, and its paperclip in the ink. */
export const pinnedDrawing = ({ rect, colour }: PinnedShape): GlyphDrawing =>
  glyphDrawing(rect, PAPERCLIP, colour);

type GlyphDrawing = {
  readonly fill: { readonly points: readonly PagePoint[]; readonly colour: string };
  readonly strokes: readonly {
    readonly points: readonly PagePoint[];
    readonly width: number;
    readonly round: true;
    readonly closed: boolean;
  }[];
};

function glyphDrawing(rect: Box, art: GlyphArt, colour: string): GlyphDrawing {
  const [left, bottom, right, top] = rect;
  const side = Math.min(right - left, top - bottom);
  const at = ([u, v]: Unit): PagePoint => ({
    x: left + u * (right - left),
    y: bottom + v * (top - bottom),
  });
  const width = side * NOTE_LINE_SHARE;
  const body = art.body.map(at);
  return {
    fill: { points: body, colour },
    strokes: [
      { points: body, width, round: true, closed: true },
      ...art.lines.map((line) => ({
        points: line.map(at),
        width,
        round: true as const,
        closed: false,
      })),
    ],
  };
}
