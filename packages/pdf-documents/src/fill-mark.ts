// The fill marks (docs/specs/035-pdf-documents/fields.md "A PDF with no fields", "Placing a fill mark"): a Tick, a
// Cross, a Dot, a Circle or a Line placed by a press, sized to the page's box it lands in or centred on the press, each
// made as the mark of its kind (a Drawing, an Ellipse, a Line) and named by its subject, so it is changed, written and
// read back as that kind is.
import {
  PDF_FILL_BOX_MAX_PT,
  PDF_FILL_CIRCLE_OUTSET_PT,
  PDF_FILL_CIRCLE_PT,
  PDF_FILL_LINE_PT,
  PDF_FILL_LINE_WIDTH_PT,
  PDF_FILL_MARK_COLOUR,
  PDF_FILL_MARK_INSET,
  PDF_FILL_MARK_LINE_MAX_PT,
  PDF_FILL_MARK_LINE_SHARE,
  PDF_FILL_MARK_PT,
  PDF_MARK_WIDTH_MIN_PT,
} from './limits';
import { Mark, type Box } from './mark';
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

export const FillMark = {
  /** The smallest of the page's boxes holding the press whose sides are each at most `PDF_FILL_BOX_MAX_PT`. */
  boxAt: (rules: PageRules, at: PagePoint): Box | null => {
    let found: Box | null = null;
    for (const box of rules.boxes) {
      const { wide, high } = sides(box);
      if (wide > PDF_FILL_BOX_MAX_PT || high > PDF_FILL_BOX_MAX_PT || !holds(box, at)) continue;
      if (!found || wide * high < sides(found).wide * sides(found).high) found = box;
    }
    return found;
  },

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
