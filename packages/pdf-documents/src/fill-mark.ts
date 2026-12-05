// The fill marks (docs/specs/035-pdf-documents/fields.md "A PDF with no fields", "Placing a fill mark"): a Tick, a
// Cross, a Dot, a Circle or a Line placed by a press, sized to the page's box it lands in or centred on the press, each
// made as the mark of its kind (a Drawing, an Ellipse, a Line) and named by its subject, so it is changed, written and
// read back as that kind is; and a fill Text opened where a press lands, combed in a row of boxes ("Comb spacing").
// On a page the file turns, each is reckoned as the page reads, the page's lines and boxes read so, and placed back on
// the page (marks.md "On a page the file turns").
import {
  PDF_FILL_BOX_MAX_PT,
  PDF_FILL_CIRCLE_OUTSET_PT,
  PDF_FILL_COMB_SLACK_PT,
  PDF_FILL_CIRCLE_PT,
  PDF_FILL_LINE_PT,
  PDF_FILL_LINE_WIDTH_PT,
  PDF_FILL_MARK_COLOUR,
  PDF_FILL_MARK_INSET,
  PDF_FILL_MARK_LINE_MAX_PT,
  PDF_FILL_MARK_LINE_SHARE,
  PDF_FILL_MARK_PT,
  PDF_FILL_SNAP_PT,
  PDF_FILL_TEXT_PADDING_PT,
  PDF_FILL_TEXT_SIZE_PT,
  PDF_MARK_WIDTH_MIN_PT,
  PDF_TEXT_BOX_WIDTH_PT,
  PDF_TEXT_PADDING_PT,
  PDF_TEXT_SIZE_MIN_PT,
} from './limits';
import { Mark, type Box, type Segment, type Stroke } from './mark';
import { PageReading } from './page-reading';
import { TextLook } from './text-look';
import { TYPED_LINE_HEIGHT, TypedLayout } from './typed-layout';
import type { PageName } from './page-name';
import type { PageRules } from './page-rules';
import type { PagePoint } from './engine-contract';

export const FILL_MARKS = ['tick', 'cross', 'dot', 'circle', 'line'] as const;
export type FillMarkKind = (typeof FILL_MARKS)[number];

/** Each fill mark's name as a person reads it, and its subject; a Line's is its kind's own, so it carries none. */
export const FILL_MARK_LABELS = {
  tick: 'Tick',
  cross: 'Cross',
  dot: 'Dot',
  circle: 'Circle',
  line: 'Line',
} as const satisfies Readonly<Record<FillMarkKind, string>>;

/** Who places a fill mark, where and when. */
export type FillMarkBy = {
  readonly id: string;
  readonly page: PageName;
  readonly author: string;
  readonly authorKey?: string | null;
  readonly createdAt: number;
};

const sides = ([left, bottom, right, top]: Box) => ({ wide: right - left, high: top - bottom });
const holds = ([left, bottom, right, top]: Box, { x, y }: PagePoint): boolean =>
  x >= left && x <= right && y >= bottom && y <= top;

/** The square a Tick or a Cross is drawn in: inset in its box, or `PDF_FILL_MARK_PT` across on the press. */
function squareOf(at: PagePoint, box: Box | null): Box {
  const middle = box ? { x: (box[0] + box[2]) / 2, y: (box[1] + box[3]) / 2 } : at;
  const { wide, high } = box ? sides(box) : { wide: PDF_FILL_MARK_PT, high: PDF_FILL_MARK_PT };
  const half = (Math.min(wide, high) * (box ? 1 - 2 * PDF_FILL_MARK_INSET : 1)) / 2;
  return [middle.x - half, middle.y - half, middle.x + half, middle.y + half];
}

/** The square shrunk about its middle to `share` of its side. */
function shrunk([left, bottom, right, top]: Box, share: number): Box {
  const x = (left + right) / 2;
  const y = (bottom + top) / 2;
  const half = ((right - left) * share) / 2;
  return [x - half, y - half, x + half, y + half];
}

/** A Tick's or a Cross's line: a share of its side, held between the least a mark's line is and the most. */
const lineFor = (side: number): number =>
  Math.min(
    Math.max(side * PDF_FILL_MARK_LINE_SHARE, PDF_MARK_WIDTH_MIN_PT),
    PDF_FILL_MARK_LINE_MAX_PT,
  );

/** Where a fill Text opens and how it is set (fields.md "Placing a fill mark": Text): its box's top left, how wide it
 *  is while typed in and how high at the least, whether it narrows to its words, its size and font, and what it took. */
export type FillTextOpening = {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly narrows: boolean;
  readonly size: number;
  /** The Font menu's family; absent for Helvetica. */
  readonly font?: string;
  /** A comb row's pitch, where it opens combed (fields.md "Comb spacing"). */
  readonly comb?: number;
  readonly at: 'comb' | 'box' | 'line' | 'press';
};

/** The nearest level line a Text pressed at `at` sits on: under the press by at most PDF_FILL_SNAP_PT, or over it by
 *  at most PDF_FILL_TEXT_PADDING_PT, its ends either side of the press. */
function lineUnder(rules: PageRules, at: PagePoint): Segment | null {
  let found: Segment | null = null;
  let best = Infinity;
  for (const line of rules.lines) {
    const [x1, y1, x2, y2] = line;
    if (y1 !== y2 || at.x < Math.min(x1, x2) || at.x > Math.max(x1, x2)) continue;
    const below = at.y - y1;
    if (below > PDF_FILL_SNAP_PT || below < -PDF_FILL_TEXT_PADDING_PT) continue;
    if (Math.abs(below) < best) {
      best = Math.abs(below);
      found = line;
    }
  }
  return found;
}

/** The smallest box holding the press no higher than PDF_FILL_BOX_MAX_PT, however wide. */
function rowAt(rules: PageRules, at: PagePoint): Box | null {
  let found: Box | null = null;
  for (const box of rules.boxes) {
    const { wide, high } = sides(box);
    if (high > PDF_FILL_BOX_MAX_PT || !holds(box, at)) continue;
    if (!found || wide * high < sides(found).wide * sides(found).high) found = box;
  }
  return found;
}

/** The cell of a comb row a press lands in, and the row's pitch (fields.md "Comb spacing"). */
export type CombCell = { readonly cell: Box; readonly pitch: number };

const near = (a: number, b: number): boolean => Math.abs(a - b) <= PDF_FILL_COMB_SLACK_PT;

/** The smallest box holding the press whose sides are each at most PDF_FILL_BOX_MAX_PT. */
function boxAt(rules: PageRules, at: PagePoint): Box | null {
  let found: Box | null = null;
  for (const box of rules.boxes) {
    const { wide, high } = sides(box);
    if (wide > PDF_FILL_BOX_MAX_PT || high > PDF_FILL_BOX_MAX_PT || !holds(box, at)) continue;
    if (!found || wide * high < sides(found).wide * sides(found).high) found = box;
  }
  return found;
}

/** The box pressed and its nearest alike neighbour, left or right, at most half a box's width apart. */
function rowOfBoxes(rules: PageRules, at: PagePoint): CombCell | null {
  const cell = boxAt(rules, at);
  if (!cell) return null;
  const { wide, high } = sides(cell);
  let pitch: number | null = null;
  for (const box of rules.boxes) {
    if (box === cell || !near(sides(box).wide, wide) || !near(sides(box).high, high)) continue;
    if (!near(box[1], cell[1])) continue;
    const apart = Math.abs(box[0] - cell[0]);
    const gap = apart - wide;
    if (gap < -PDF_FILL_COMB_SLACK_PT || gap > wide / 2) continue;
    if (pitch === null || apart < pitch) pitch = apart;
  }
  return pitch !== null && pitch <= PDF_FILL_BOX_MAX_PT ? { cell, pitch } : null;
}

/** The smallest box holding the press no higher than PDF_FILL_BOX_MAX_PT, parted by its upright lines, each at
 *  least half its height, into at least two cells alike in width, each at most PDF_FILL_BOX_MAX_PT wide. */
function partedBox(rules: PageRules, at: PagePoint): CombCell | null {
  const box = rowAt(rules, at);
  if (!box) return null;
  const [left, bottom, right, top] = box;
  const { high } = sides(box);
  const parts = rules.lines
    .filter(([x1, y1, x2, y2]) => {
      if (x1 !== x2 || x1 <= left + PDF_FILL_COMB_SLACK_PT || x1 >= right - PDF_FILL_COMB_SLACK_PT)
        return false;
      const inside = Math.min(top, Math.max(y1, y2)) - Math.max(bottom, Math.min(y1, y2));
      return inside >= high / 2;
    })
    .map(([x]) => x)
    .sort((a, b) => a - b);
  if (parts.length === 0) return null;
  const edges = [left, ...parts, right];
  const widths = edges.slice(1).map((edge, at) => edge - edges[at]!);
  const pitch = (right - left) / widths.length;
  if (pitch > PDF_FILL_BOX_MAX_PT || !widths.every((width) => near(width, pitch))) return null;
  const index = Math.min(widths.length - 1, Math.max(0, Math.floor((at.x - left) / pitch)));
  return { cell: [edges[index]!, bottom, edges[index + 1]!, top], pitch };
}

/** The cell of a comb row a press lands in: a row of boxes first, then a box parted into cells; null in none. */
const combAt = (rules: PageRules, at: PagePoint): CombCell | null =>
  rowOfBoxes(rules, at) ?? partedBox(rules, at);

/** A Text's size in a box `high` points high: the size given, made smaller where the box is too low for it. */
const sizeIn = (high: number, size: number): number =>
  Math.max(
    PDF_TEXT_SIZE_MIN_PT,
    Math.min(size, (high - 2 * PDF_TEXT_PADDING_PT) / TYPED_LINE_HEIGHT),
  );

/** How a fill Text pressed at `at` opens, from the page's lines and boxes and its nearest text's look (none: no text). */
function textAt(
  rules: PageRules,
  look: TextLook | null,
  at: PagePoint,
  page: Box,
): FillTextOpening {
  const size = look?.size ?? PDF_FILL_TEXT_SIZE_PT;
  const font = look ? TextLook.font(look) : undefined;
  const set = { ...(font ? { font } : {}) };
  const comb = combAt(rules, at);
  if (comb) {
    const [left, bottom, , top] = comb.cell;
    const sized = sizeIn(top - bottom, size);
    const height = TypedLayout.height(1, sized);
    return {
      ...set,
      at: 'comb',
      left,
      top: (bottom + top) / 2 + height / 2,
      width: comb.pitch,
      height,
      narrows: false,
      size: sized,
      comb: comb.pitch,
    };
  }
  const box = rowAt(rules, at);
  if (box) {
    const { wide, high } = sides(box);
    const sized = sizeIn(high, size);
    const height = TypedLayout.height(1, sized);
    const middle = (box[1] + box[3]) / 2;
    return {
      ...set,
      at: 'box',
      left: box[0],
      top: middle + height / 2,
      width: wide,
      height,
      narrows: false,
      size: sized,
    };
  }
  const line = lineUnder(rules, at);
  if (line) {
    const right = Math.max(line[0], line[2]);
    const narrowest = size + 2 * PDF_TEXT_PADDING_PT;
    const left = Math.max(Math.min(line[0], line[2]), Math.min(at.x, right - narrowest));
    const height = TypedLayout.height(1, size);
    // As wide as the line is to its end, or a Text's first width where that is wider, so words run on past a short
    // line's end rather than wrap across it; held to the page.
    const width = Math.min(Math.max(right - left, PDF_TEXT_BOX_WIDTH_PT), page[2] - left);
    return {
      ...set,
      at: 'line',
      left,
      top: line[1] + height,
      width,
      height,
      narrows: true,
      size,
    };
  }
  const width = Math.min(PDF_TEXT_BOX_WIDTH_PT, page[2] - page[0]);
  return { ...set, at: 'press', left: at.x, top: at.y, width, height: 0, narrows: true, size };
}

/** Flat x, y pairs as the page reads them, on the page. */
const strokeOnPage = (stroke: Stroke, reading: PageReading): number[] =>
  stroke.flatMap((n, at) => {
    if (at % 2 === 1) return [];
    const { x, y } = PageReading.toPage(reading, { x: n, y: stroke[at + 1]! });
    return [x, y];
  });

export const FillMark = {
  /** The page's lines and boxes as the page reads them; the rules themselves on a page the file does not turn. */
  rulesAsRead: (rules: PageRules, reading: PageReading): PageRules => {
    if (!reading.turn) return rules;
    return {
      ...rules,
      lines: rules.lines.map(([x1, y1, x2, y2]) => {
        const a = PageReading.fromPage(reading, { x: x1, y: y1 });
        const b = PageReading.fromPage(reading, { x: x2, y: y2 });
        return [a.x, a.y, b.x, b.y];
      }),
      boxes: rules.boxes.map((box) => PageReading.boxAsRead(reading, box)),
    };
  },

  /**
   * A fill mark made as the page reads placed on the page: a Drawing's and a Line's points where they fall on it, a
   * Dot or a Circle standing at the page's turn; the mark itself on a page the file does not turn.
   */
  onPage: (mark: Mark, reading: PageReading): Mark => {
    if (!reading.turn) return mark;
    if (mark.kind === 'drawing')
      return { ...mark, strokes: mark.strokes.map((stroke) => strokeOnPage(stroke, reading)) };
    if (mark.kind === 'line')
      return { ...mark, line: strokeOnPage(mark.line, reading) as unknown as Segment };
    if (mark.kind === 'ellipse') return { ...mark, ...PageReading.placed(reading, mark.rect) };
    return mark;
  },


  /** The smallest of the page's boxes holding the press whose sides are each at most `PDF_FILL_BOX_MAX_PT`. */
  boxAt,

  combAt,

  textAt,

  /** The fill mark of `kind` placed by a press at `at`, sized to `box` where it landed in one; null where no mark is. */
  place: (kind: FillMarkKind, at: PagePoint, box: Box | null, by: FillMarkBy): Mark | null => {
    const base = {
      id: by.id,
      page: by.page,
      colour: PDF_FILL_MARK_COLOUR,
      opacity: 1,
      author: by.author,
      ...Mark.keyed(by.authorKey),
      createdAt: by.createdAt,
    };
    const named = { ...base, subject: FILL_MARK_LABELS[kind] };
    const square = squareOf(at, box);
    const [left, bottom, right, top] = square;
    const side = right - left;
    switch (kind) {
      case 'tick':
        return Mark.drawing({
          ...named,
          strokes: [
            [left, bottom + side * 0.5, left + side * 0.375, bottom + side * 0.1, right, top],
          ],
          width: lineFor(side),
        });
      case 'cross':
        return Mark.drawing({
          ...named,
          strokes: [
            [left, bottom, right, top],
            [left, top, right, bottom],
          ],
          width: lineFor(side),
        });
      case 'dot':
        return Mark.shape('ellipse', {
          ...named,
          rect: shrunk(square, 0.5),
          fill: PDF_FILL_MARK_COLOUR,
          width: PDF_FILL_LINE_WIDTH_PT,
        });
      case 'circle': {
        const out = PDF_FILL_CIRCLE_OUTSET_PT;
        const half = PDF_FILL_CIRCLE_PT / 2;
        const rect: Box = box
          ? [box[0] - out, box[1] - out, box[2] + out, box[3] + out]
          : [at.x - half, at.y - half / 2, at.x + half, at.y + half / 2];
        return Mark.shape('ellipse', { ...named, rect, width: PDF_FILL_LINE_WIDTH_PT });
      }
      case 'line': {
        const half = PDF_FILL_LINE_PT / 2;
        const y = box ? (box[1] + box[3]) / 2 : at.y;
        const line = box
          ? ([box[0], y, box[2], y] as const)
          : ([at.x - half, y, at.x + half, y] as const);
        return Mark.line('line', { ...base, line, width: PDF_FILL_LINE_WIDTH_PT });
      }
    }
  },
} as const;
