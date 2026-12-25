import { describe, expect, it } from 'vitest';
import {
  ROUTE_BEHIND_MARGIN,
  ROUTE_BEHIND_REACH,
  arrowRoutesBehind,
  occluderTreeFor,
  routeBehindHoles,
  routeBehindQueryRect,
} from './arrow-behind';
import { buildElementGrid, queryElementGrid } from './element-grid';
import { createShape } from './shape-factory';
import { createArrow } from './factories';
import type { Point } from './geometry-primitives';
import { arrowPathD, arrowPathPolyline, type ArrowPathStyle } from './arrow-path';
import type { ArrowElement, Element, PathElement, ShapeElement } from './index';
import { encodeStrokePoints } from './stroke-points';

const M = ROUTE_BEHIND_MARGIN;

const box = (id: string, x: number, y: number, over: Partial<ShapeElement> = {}): ShapeElement => ({
  id,
  type: 'shape',
  shape: 'square',
  x,
  y,
  width: 100,
  height: 100,
  ...over,
});

// A long horizontal arrow from (0,50) to (600,50), free at both ends
// unless a test pins it.
const arrow = (over: Partial<ArrowElement> = {}): ArrowElement => ({
  id: 'a1',
  type: 'arrow',
  from: { kind: 'free', x: 0, y: 50 },
  to: { kind: 'free', x: 600, y: 50 },
  ...over,
});

const from = { x: 0, y: 50 };
const to = { x: 600, y: 50 };
const lineOf = (from: Point, to: Point, pathD = `M ${from.x} ${from.y} L ${to.x} ${to.y}`) => ({
  from,
  to,
  pathD,
});
const straight = lineOf(from, to);

describe('arrowRoutesBehind', () => {
  it('is on unless explicitly turned off — absent means the default', () => {
    expect(arrowRoutesBehind(arrow())).toBe(true);
    expect(arrowRoutesBehind(arrow({ routeBehind: true }))).toBe(true);
    expect(arrowRoutesBehind(arrow({ routeBehind: false }))).toBe(false);
  });
});

describe('routeBehindHoles', () => {
  it('punches a margin-inflated hole for a box in the way', () => {
    const holes = routeBehindHoles(arrow(), straight, [box('b', 200, 0)]);
    expect(holes).toEqual([{ x: 200 - M, y: 0 - M, width: 100 + 2 * M, height: 100 + 2 * M }]);
  });

  it('returns nothing when the arrow has opted out', () => {
    const holes = routeBehindHoles(arrow({ routeBehind: false }), straight, [box('b', 200, 0)]);
    expect(holes).toEqual([]);
  });

  it('cuts every box in the way, not just the first', () => {
    const holes = routeBehindHoles(arrow(), straight, [
      box('b1', 150, 0),
      box('b2', 320, 0),
      box('b3', 470, 0),
    ]);
    expect(holes).toHaveLength(3);
  });

  it('never cuts the elements the arrow connects', () => {
    // The line has to reach their edges, and the arrowhead sits on one.
    const pinned = arrow({
      from: { kind: 'pinned', elementId: 'src', anchor: 'e' },
      to: { kind: 'pinned', elementId: 'dst', anchor: 'w' },
    });
    const holes = routeBehindHoles(pinned, straight, [
      box('src', 0, 0),
      box('dst', 500, 0),
      box('mid', 250, 0),
    ]);
    expect(holes).toHaveLength(1);
    expect(holes[0]!.x).toBe(250 - M);
  });

  it('never cuts a box that CONTAINS an endpoint', () => {
    // An arrow drawn out of an overlapping element: cutting its container
    // would erase the line at its own start.
    const holes = routeBehindHoles(arrow(), straight, [box('wrap', -50, -50, { width: 200 })]);
    expect(holes).toEqual([]);
  });

  it('never cuts a box the arrow merely stops SHORT of — that would eat the arrowhead', () => {
    // The endpoint sits in the margin ring rather than inside the box: an
    // unpinned arrow ending a few units shy of it. The arrowhead lives at
    // that endpoint, so punching the hole erased the head and left the
    // line running into nothing.
    const nearTo = box('target', to.x + 4, 0);
    expect(routeBehindHoles(arrow(), straight, [nearTo])).toEqual([]);
    // Same at the tail end.
    const nearFrom = box('src', from.x - 100 - 4, 0);
    expect(routeBehindHoles(arrow(), straight, [nearFrom])).toEqual([]);
    // But a box a clear distance past the endpoint is still fair game
    // (it just won't intersect the arrow's bounds, so no hole either).
    const wellPast = box('far', to.x + 5 * ROUTE_BEHIND_MARGIN, 0);
    expect(routeBehindHoles(arrow(), straight, [wellPast])).toEqual([]);
  });

  it('ignores frames — a section backdrop must never break the arrows inside it', () => {
    const holes = routeBehindHoles(arrow(), straight, [
      box('section', -100, -100, { shape: 'frame', width: 800, height: 400 }),
    ]);
    expect(holes).toEqual([]);
  });

  it('ignores swimlanes, which a hand-off arrow crosses by design', () => {
    const holes = routeBehindHoles(arrow(), straight, [
      box('lane', -100, -100, { shape: 'lane', width: 800, height: 400 }),
    ]);
    expect(holes).toEqual([]);
  });

  it('ignores text and annotations, which have no fill to hide behind', () => {
    const text: Element = {
      id: 't',
      type: 'text',
      x: 200,
      y: 0,
      width: 80,
      height: 30,
      label: 'x',
    };
    const note: Element = { id: 'n', type: 'annotation', x: 300, y: 0, width: 44, height: 44 };
    expect(routeBehindHoles(arrow(), straight, [text, note])).toEqual([]);
  });

  it('cuts stickies, images and tables — they are opaque boxes', () => {
    const sticky: Element = { id: 's', type: 'sticky', x: 150, y: 0, width: 80, height: 80 };
    const image: Element = {
      id: 'i',
      type: 'image',
      x: 300,
      y: 0,
      width: 80,
      height: 80,
      imageId: null,
    };
    expect(routeBehindHoles(arrow(), straight, [sticky, image])).toHaveLength(2);
  });

  it('ignores boxes nowhere near the arrow', () => {
    const holes = routeBehindHoles(arrow(), straight, [box('far', 200, 900)]);
    expect(holes).toEqual([]);
  });

  it('ignores arrows and freehand — neither is a box', () => {
    const other: Element = {
      id: 'a2',
      type: 'arrow',
      from: { kind: 'free', x: 100, y: 0 },
      to: { kind: 'free', x: 200, y: 100 },
    };
    expect(routeBehindHoles(arrow(), straight, [other])).toEqual([]);
  });

  it('ignores a freehand stroke: ink is not a box to hide behind', () => {
    const stroke = {
      id: 'f1',
      type: 'freehand',
      x: 200,
      y: 0,
      width: 100,
      height: 100,
      packedPoints: encodeStrokePoints([
        { nx: 0, ny: 0 },
        { nx: 1, ny: 1 },
      ]),
      closed: false,
      penWidth: 1.5,
    } as Element;
    expect(routeBehindHoles(arrow(), straight, [stroke])).toEqual([]);
  });

  it('ignores a shape with no fill, such as a whiteboard outline', () => {
    const outline = box('o', 200, 0, { fillColor: 'transparent' });
    expect(routeBehindHoles(arrow(), straight, [outline])).toEqual([]);
  });

  describe('a path', () => {
    const path = (over: Partial<PathElement> = {}): PathElement => ({
      id: 'p1',
      type: 'path',
      x: 200,
      y: 0,
      width: 100,
      height: 100,
      nodes: [
        { nx: 0, ny: 0, mode: 'corner' },
        { nx: 0.5, ny: 1, mode: 'corner' },
        { nx: 1, ny: 0, mode: 'corner' },
      ],
      closed: false,
      ...over,
    });

    it('ignores an open path: a curve paints no fill to hide behind', () => {
      expect(routeBehindHoles(arrow(), straight, [path({ fillColor: '#ffffff' })])).toEqual([]);
    });

    it('ignores a closed path with no fill', () => {
      const outline = path({ closed: true, fillColor: 'transparent' });
      expect(routeBehindHoles(arrow(), straight, [outline])).toEqual([]);
    });

    it('cuts around a closed, filled path', () => {
      const holes = routeBehindHoles(arrow(), straight, [
        path({ closed: true, fillColor: '#ffffff' }),
      ]);
      expect(holes).toHaveLength(1);
    });
  });
});

// docs/specs/008-canvas/canvas-performance.md: an arrow asks the element grid for its neighbours.
// The holes from the grid's candidates are exactly the holes from the whole board.
describe('route-behind holes from the element grid', () => {
  it('match the whole board over randomised boards and arrows', () => {
    let seed = 11;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let board = 0; board < 20; board++) {
      const els = Array.from({ length: 80 }, () => {
        const el = createShape('square', rand() * 3000, rand() * 2000);
        return { ...el, width: 40 + rand() * 300, height: 40 + rand() * 200, fillColor: '#ffffff' };
      });
      const grid = buildElementGrid(els);
      for (let n = 0; n < 15; n++) {
        const from = { x: rand() * 3000, y: rand() * 2000 };
        const to = { x: rand() * 3000, y: rand() * 2000 };
        const arrow = createArrow(from.x, from.y, to.x, to.y);
        const near = queryElementGrid(grid, routeBehindQueryRect(from, to));
        const line = lineOf(from, to);
        const whole = routeBehindHoles(arrow, line, els);
        expect(routeBehindHoles(arrow, line, near)).toEqual(whole);
        expect(routeBehindHoles(arrow, line, occluderTreeFor(els))).toEqual(whole);
      }
    }
  });
});

// docs/specs/008-canvas/arrow-route-behind.md "How": a hole is written only where the drawn line comes near it.
describe('holes the line never reaches', () => {
  it('leaves out a box that only shares the rectangle between the ends', () => {
    const corner = box('corner', 500, 0);
    expect(
      routeBehindHoles(arrow(), lineOf({ x: 0, y: 0 }, { x: 1000, y: 1000 }), [corner]),
    ).toEqual([]);
  });

  it('keeps every box a line of any style comes near, by walking the line itself', () => {
    let seed = 7;
    const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const styles: ArrowPathStyle[] = ['straight', 'curved', 'angled', 's-curve'];
    let [kept, dropped] = [0, 0];
    for (let n = 0; n < 160; n++) {
      const [from, to] = [
        { x: rand() * 3000, y: rand() * 2000 },
        { x: rand() * 3000, y: rand() * 2000 },
      ];
      const style = styles[n % styles.length]!;
      const own = createArrow(from.x, from.y, to.x, to.y);
      const bends =
        n % 3 === 0 && style !== 's-curve' ? [{ dx: rand() * 400, dy: rand() * 400 }] : undefined;
      const shape = [style, from, to, own.from, own.to, undefined, undefined, bends] as const;
      const line = lineOf(from, to, arrowPathD(...shape));
      const walked = arrowPathPolyline(...shape).flatMap((b, i, all) => {
        const a = all[i - 1] ?? b;
        const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 4) || 1;
        return Array.from({ length: steps }, (_, k) => ({
          x: a.x + ((b.x - a.x) * k) / steps,
          y: a.y + ((b.y - a.y) * k) / steps,
        }));
      });
      for (let k = 0; k < 40; k++) {
        const b = box(`b${k}`, rand() * 3000, rand() * 2000);
        const [hole] = routeBehindHoles(own, { ...line, pathD: 'unread' }, [b]);
        if (!hole) continue;
        const gap = Math.min(
          ...walked.map((p) =>
            Math.hypot(
              Math.max(hole.x - p.x, 0, p.x - hole.x - hole.width),
              Math.max(hole.y - p.y, 0, p.y - hole.y - hole.height),
            ),
          ),
        );
        const cuts = routeBehindHoles(own, line, [b]).length === 1;
        if (cuts) kept++;
        else dropped++;
        if (!cuts) expect(gap).toBeGreaterThan(ROUTE_BEHIND_REACH - 4);
      }
    }
    expect(kept).toBeGreaterThan(100);
    expect(dropped).toBeGreaterThan(kept);
  });

  it('reaches as far as a thick stroke and its head do', () => {
    const slanted = lineOf({ x: 0, y: 0 }, { x: 1000, y: 1000 });
    const beside = [box('beside', 540, 370)];
    expect(routeBehindHoles(arrow({ strokeWidth: 2 }), slanted, beside)).toEqual([]);
    expect(routeBehindHoles(arrow({ strokeWidth: 40 }), slanted, beside)).toHaveLength(1);
    const byTheHead = [box('by the head', 1010, 850)];
    expect(routeBehindHoles(arrow(), slanted, byTheHead)).toEqual([]);
    expect(
      routeBehindHoles(arrow({ arrowheadSize: 'extra-large' }), slanted, byTheHead),
    ).toHaveLength(1);
  });

  it('keeps every box in the rectangle when the path cannot be read', () => {
    const line = lineOf({ x: 0, y: 0 }, { x: 1000, y: 1000 }, 'M 0 0 A 1 1 0 0 0 9 9');
    const els = [box('corner', 500, 0)];
    expect(routeBehindHoles(arrow(), line, els)).toHaveLength(1);
    expect(routeBehindHoles(arrow(), line, occluderTreeFor(els))).toHaveLength(1);
  });
});
