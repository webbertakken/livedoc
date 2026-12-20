// A mark resized by its handles (docs/specs/035-pdf-documents/marks.md "Changing a mark": Handles, what a box's new size
// does, a line's end, a Callout's tip and knee): which handles a kind has, the box its box handles size, the mark's
// geometry in a new box, and a point handle moved. A text mark has none: it is the glyphs it covers. Pure geometry in
// page space; which way a handle points on screen is the surface's.
import type { PagePoint } from './engine-contract';
import { PDF_TEXT_PADDING_PT } from './limits';
import { Mark, type Box, type CalloutLine, type Stroke, type TypedMark } from './mark';
import type { MarkPlace } from './mark-place';
import { MarkTurn } from './mark-turn';
import { middleOf } from './turn-geometry';
import { TypedLayout } from './typed-layout';

/** A box's handles, named for where they sit as the box shows; a line's two ends; a Callout's tip and knee. */
export const BOX_HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const;
export type BoxHandle = (typeof BOX_HANDLES)[number];
/** A Polygon's, a Cloud's or Connected lines' corner, by its place in order. */
export type CornerHandle = `corner-${number}`;
export type PointHandle = 'start' | 'end' | 'tip' | 'knee' | CornerHandle;
export type MarkHandle = BoxHandle | PointHandle;

/** Where `n` falls in the span `from`, mapped onto the span `to`; a span of no length keeps its offset. */
const remap = (
  n: number,
  from: readonly [number, number],
  to: readonly [number, number],
): number =>
  from[1] === from[0]
    ? n - from[0] + to[0]
    : to[0] + ((n - from[0]) / (from[1] - from[0])) * (to[1] - to[0]);

type Typed = Mark & { words: string; size: number; font?: string; comb?: number };

/**
 * A Text's or a Callout's box in `box`: at least one character wide, and as high as its words, growing down; a combed
 * Text's as wide as its cells (fields.md "Comb spacing").
 */
function typedBox(mark: Typed, [left, bottom, right, top]: Box): Box {
  if (mark.comb) {
    const comb = TypedLayout.combHeld(mark.words, mark.size, mark.comb, mark.font);
    const high = Math.max(
      top - bottom,
      TypedLayout.height(TypedLayout.rows(mark.words), mark.size),
    );
    return [left, top - high, left + TypedLayout.cells(mark.words) * comb, top];
  }
  const wide = Math.max(right - left, mark.size + 2 * PDF_TEXT_PADDING_PT);
  const lines = TypedLayout.lines(mark.words, mark.size, wide, mark.font).length;
  const high = Math.max(top - bottom, TypedLayout.height(lines, mark.size));
  return [left, top - high, left + wide, top];
}

/** The corner a handle names, by its place; null for any other handle. */
function cornerOf(handle: MarkHandle): number | null {
  const named = /^corner-(\d+)$/.exec(handle);
  return named ? Number(named[1]) : null;
}

/**
 * A place worked out in a turned mark's own frame, as it lies on the page: its box moved so its middle sits where the
 * mark's frame puts it, so every point of it lands where that frame put it, and a Callout's line run again from its tip
 * to that box as it stands; the place itself for an upright mark.
 */
function inFrame(mark: Mark, place: MarkPlace): MarkPlace {
  const turn = MarkTurn.angleOf(mark);
  if (!('rect' in place) || !turn) return place;
  const middle = middleOf(place.rect);
  const shown = MarkTurn.fromFrame(middle, mark);
  const [left, bottom, right, top] = place.rect;
  const dx = shown.x - middle.x;
  const dy = shown.y - middle.y;
  const rect: Box = [left + dx, bottom + dy, right + dx, top + dy];
  if (!('callout' in place)) return { ...place, rect };
  const [x, y] = place.callout;
  return { rect, callout: MarkTurn.calloutLine({ x, y }, rect, turn) };
}

/**
 * The page as a mark's own frame holds it: the bounds of its corners turned back about the mark's middle, so a Text
 * standing at its page's turn grows down and is held on the page as it reads (marks.md "On a page the file turns").
 */
function pageInFrame(mark: Mark, page: Box): Box {
  if (!MarkTurn.angleOf(mark)) return page;
  const [left, bottom, right, top] = page;
  const corners = [
    { x: left, y: bottom },
    { x: right, y: bottom },
    { x: right, y: top },
    { x: left, y: top },
  ].map((corner) => MarkTurn.toFrame(corner, mark));
  const xs = corners.map(({ x }) => x);
  const ys = corners.map(({ y }) => y);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** A mark's geometry in the box given, as though upright; null for a mark with no box. */
function reboxedUpright(mark: Mark, box: Box): MarkPlace | null {
  const was = MarkReshape.box(mark);
  if (!was) return null;
  const xs = [was[0], was[2]] as const;
  const ys = [was[1], was[3]] as const;
  const reboxedStroke = (stroke: Stroke): Stroke =>
    stroke.map((n, at) =>
      at % 2 === 0 ? remap(n, xs, [box[0], box[2]]) : remap(n, ys, [box[1], box[3]]),
    );
  if (mark.kind === 'drawing') return { strokes: mark.strokes.map(reboxedStroke) };
  if ('corners' in mark) return { corners: reboxedStroke(mark.corners) };
  if (mark.kind === 'text' && mark.comb) {
    const comb = TypedLayout.combHeld(
      mark.words,
      mark.size,
      (box[2] - box[0]) / TypedLayout.cells(mark.words),
      mark.font,
    );
    const rect = typedBox({ ...mark, comb }, [box[0], was[1], box[0], was[3]]);
    return { rect, comb };
  }
  if (mark.kind === 'text') return { rect: typedBox(mark, box) };
  if (mark.kind === 'callout') {
    const rect = typedBox(mark, box);
    const [x, y] = mark.callout;
    return { rect, callout: TypedLayout.calloutLine({ x, y }, rect) };
  }
  if (mark.kind === 'redaction')
    return Mark.isAreaRedaction(mark) ? { quads: [Mark.quadOf(box)] } : null;
  return { rect: box };
}

export const MarkReshape = {
  /** The handles a mark is resized by. */
  handles: (mark: Mark): readonly MarkHandle[] => {
    if (Mark.isText(mark)) return [];
    if (mark.kind === 'redaction') return Mark.isAreaRedaction(mark) ? BOX_HANDLES : [];
    if (mark.kind === 'text' && mark.comb) return ['e'];
    if ('line' in mark) return ['start', 'end'];
    if ('corners' in mark)
      return Array.from(
        { length: mark.corners.length / 2 },
        (_, at): CornerHandle => `corner-${at}`,
      );
    return mark.kind === 'callout' ? [...BOX_HANDLES, 'tip', 'knee'] : BOX_HANDLES;
  },

  /**
   * The box a mark's box handles size: its rect (a turned mark's upright, in its own frame: `MarkTurn.toFrame` takes a
   * pointer there), or a Drawing's bounds; null for a line or a text mark.
   */
  box: (mark: Mark): Box | null => {
    if (Mark.isText(mark) || 'line' in mark) return null;
    if (mark.kind === 'redaction') return Mark.isAreaRedaction(mark) ? Mark.bounds(mark) : null;
    return mark.kind === 'drawing' || 'corners' in mark ? Mark.bounds(mark) : mark.rect;
  },

  /**
   * The mark's geometry in the box given, in its own frame (marks.md "Changing a mark": Rotate): a turned mark keeps its
   * angle, and every point of its new box lies on the page where its old frame put it, so the corner held stays put;
   * null for a mark with no box.
   */
  reboxed: (mark: Mark, box: Box): MarkPlace | null => {
    const place = reboxedUpright(mark, box);
    return place && inFrame(mark, place);
  },

  /**
   * A Text's or a Callout's geometry at a new size (marks.md "Changing a mark": what a new size does): its words wrapped
   * again in its box, which keeps its top, left and width, grows down to hold them and moves up onto `page` where it
   * would pass its foot; a Callout's line run again to the side facing its tip; a combed Text keeps its comb, held.
   */
  sized: (mark: TypedMark, size: number, page: Box): MarkPlace => {
    const [left, bottom, right, top] = typedBox({ ...mark, size }, mark.rect);
    const up = Math.max(0, pageInFrame(mark, page)[1] - bottom);
    const rect: Box = [left, bottom + up, right, top + up];
    if (mark.kind === 'text' && mark.comb) {
      const comb = TypedLayout.combHeld(mark.words, size, mark.comb, mark.font);
      return inFrame(mark, { rect, comb });
    }
    if (mark.kind === 'text') return inFrame(mark, { rect });
    const [x, y] = mark.callout;
    return inFrame(mark, { rect, callout: TypedLayout.calloutLine({ x, y }, rect) });
  },

  /** Where a point handle sits in page space; null for a box handle or a handle the mark has not. */
  at: (mark: Mark, handle: MarkHandle): PagePoint | null => {
    const corner = cornerOf(handle);
    if (corner !== null) {
      if (!('corners' in mark) || corner >= mark.corners.length / 2) return null;
      return { x: mark.corners[2 * corner]!, y: mark.corners[2 * corner + 1]! };
    }
    if ('line' in mark && (handle === 'start' || handle === 'end')) {
      const at = handle === 'start' ? 0 : 2;
      return { x: mark.line[at], y: mark.line[at + 1]! };
    }
    if (mark.kind === 'callout' && (handle === 'tip' || handle === 'knee')) {
      const at = handle === 'tip' ? 0 : 2;
      return { x: mark.callout[at], y: mark.callout[at + 1]! };
    }
    return null;
  },

  /** The mark's geometry with a point handle moved to `to`; null where the mark has no such handle. */
  pointed: (mark: Mark, handle: PointHandle, to: PagePoint): MarkPlace | null => {
    if (MarkReshape.at(mark, handle) === null) return null;
    const corner = cornerOf(handle);
    if (corner !== null && 'corners' in mark)
      return {
        corners: mark.corners.map((n, at) =>
          at === 2 * corner ? to.x : at === 2 * corner + 1 ? to.y : n,
        ),
      };
    if ('line' in mark) {
      const [x1, y1, x2, y2] = mark.line;
      return { line: handle === 'start' ? [to.x, to.y, x2, y2] : [x1, y1, to.x, to.y] };
    }
    const callout = mark as Mark & { rect: Box; callout: CalloutLine; turn?: number };
    if (handle === 'tip')
      return { rect: callout.rect, callout: MarkTurn.calloutLine(to, callout.rect, callout.turn) };
    const [tipX, tipY, , , endX, endY] = callout.callout;
    return { rect: callout.rect, callout: [tipX, tipY, to.x, to.y, endX, endY] };
  },
} as const;
