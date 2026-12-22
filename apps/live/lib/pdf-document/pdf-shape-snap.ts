// Snapping a line or shape as it is drawn (docs/specs/035-pdf-documents/marks.md "Making a mark": Snapping): a point of it
// moved across to the nearest upright line of the page's own, and up or down to the nearest level one, each apart and
// each only where that line runs past the point. The page's own lines are the ones its content draws, its boxes'
// sides, and its edges. Pure, in page space.
import type { Box, PagePoint, PageRules, Segment } from '@livedoc/pdf-documents';

/** A level or an upright line: where it stands, and from where to where it runs. */
type Rule = { readonly at: number; readonly from: number; readonly to: number };

/** What a page's lines and shapes snap to. */
export type SnapRules = { readonly upright: readonly Rule[]; readonly level: readonly Rule[] };

/** A point as it snapped, and the lines it snapped to, which are shown while it is drawn. */
export type Snapped = { readonly at: PagePoint; readonly lines: readonly Segment[] };

/** The sides of a box: a page's own, its edges. */
export const sidesOf = ([left, bottom, right, top]: Box): SnapRules => ({
  upright: [left, right].map((at) => ({ at, from: bottom, to: top })),
  level: [bottom, top].map((at) => ({ at, from: left, to: right })),
});

/** The lines a page's content draws, its boxes' sides among them. */
export function snapRulesOf({ boxes: drawn, lines }: PageRules): SnapRules {
  const boxes = drawn.map(sidesOf);
  return {
    upright: [
      ...lines.flatMap(([x1, y1, x2, y2]) =>
        x1 === x2 ? [{ at: x1, from: Math.min(y1, y2), to: Math.max(y1, y2) }] : [],
      ),
      ...boxes.flatMap(({ upright }) => upright),
    ],
    level: [
      ...lines.flatMap(([x1, y1, x2, y2]) =>
        y1 === y2 ? [{ at: y1, from: Math.min(x1, x2), to: Math.max(x1, x2) }] : [],
      ),
      ...boxes.flatMap(({ level }) => level),
    ],
  };
}

/** The nearest of `rules` to `at` within `reach`, among those running past `along`. */
function nearest(rules: readonly Rule[], at: number, along: number, reach: number): Rule | null {
  let found: Rule | null = null;
  for (const rule of rules) {
    if (along < rule.from - reach || along > rule.to + reach) continue;
    const away = Math.abs(rule.at - at);
    if (away <= reach && (!found || away < Math.abs(found.at - at))) found = rule;
  }
  return found;
}

/** `at` snapped to the lines given within `reach` points; as it is where none is so near. */
export function snapPoint(
  { x, y }: PagePoint,
  rules: readonly SnapRules[],
  reach: number,
): Snapped {
  const upright = nearest(
    rules.flatMap((each) => each.upright),
    x,
    y,
    reach,
  );
  const level = nearest(
    rules.flatMap((each) => each.level),
    y,
    x,
    reach,
  );
  return {
    at: { x: upright?.at ?? x, y: level?.at ?? y },
    lines: [
      ...(upright ? [[upright.at, upright.from, upright.at, upright.to] as const] : []),
      ...(level ? [[level.from, level.at, level.to, level.at] as const] : []),
    ],
  };
}
