// docs/specs/035-pdf-documents/marks.md "On a page the file turns": the page as it reads, and a mark standing at the
// page's turn reading upright.
import { describe, expect, it } from 'vitest';
import type { Box } from './mark';
import { MarkTurn } from './mark-turn';
import { PageReading } from './page-reading';
import { PageView } from './page-view';

const PAGE: Box = [0, 0, 612, 792];

/** A page drawn as a reader draws it, turned clockwise by `turn`: page space to view space, y down, at 72 dpi. */
function readerView(page: Box, turn: 0 | 90 | 180 | 270) {
  const [l, b, r, t] = page;
  const matrices = {
    0: [1, 0, 0, -1, -l, t],
    90: [0, 1, 1, 0, -b, -l],
    180: [-1, 0, 0, 1, r, -b],
    270: [0, -1, -1, 0, t, r],
  } as const;
  return matrices[turn];
}

const round = (box: Box | readonly number[]) => box.map((n) => Math.round(n * 1000) / 1000 + 0);

describe('PageReading', () => {
  it('is the page itself on a page the file does not turn', () => {
    const reading = PageReading.of(PAGE, 0);
    expect(PageReading.box(reading)).toEqual(PAGE);
    expect(PageReading.fromPage(reading, { x: 10, y: 20 })).toEqual({ x: 10, y: 20 });
    expect(PageReading.placed(reading, [10, 20, 110, 60])).toEqual({ rect: [10, 20, 110, 60] });
  });

  it('reads a turn that is not a quarter as none', () => {
    expect(PageReading.of(PAGE, 45).turn).toBe(0);
    expect(PageReading.of(PAGE, 450).turn).toBe(90);
    expect(PageReading.of(PAGE, -90).turn).toBe(270);
  });

  it.each([90, 180, 270] as const)('takes points there and back on a page turned %i', (turn) => {
    const reading = PageReading.of([30, 40, 642, 832], turn);
    const point = { x: 100, y: 700 };
    const back = PageReading.toPage(reading, PageReading.fromPage(reading, point));
    expect(round([back.x, back.y])).toEqual([100, 700]);
  });

  it.each([0, 90, 180, 270] as const)(
    'reads the page as a reader shows it, turned %i: up, right and the size',
    (turn) => {
      const reading = PageReading.of(PAGE, turn);
      const view = readerView(PAGE, turn);
      const [left, bottom, right, top] = PageReading.box(reading);
      const sideways = turn === 90 || turn === 270;
      expect([right - left, top - bottom]).toEqual(sideways ? [792, 612] : [612, 792]);
      const at = (x: number, y: number) =>
        PageView.toView(view, PageReading.toPage(reading, { x, y }));
      const origin = at(left + 1, bottom + 1);
      const up = at(left + 1, bottom + 11);
      const across = at(left + 11, bottom + 1);
      // Up as read is up on screen (y down), right as read is right on screen.
      expect(round([up.x - origin.x, up.y - origin.y])).toEqual([0, -10]);
      expect(round([across.x - origin.x, across.y - origin.y])).toEqual([10, 0]);
    },
  );

  it.each([0, 90, 180, 270] as const)(
    'places a box as read as a mark standing at the page turned %i, reading upright',
    (turn) => {
      const reading = PageReading.of(PAGE, turn);
      const asRead: Box = [100, 200, 260, 240];
      const placed = PageReading.placed(reading, asRead);
      expect(placed.turn).toBe(MarkTurn.normal(turn));
      // Its upright box keeps the size it was given as read.
      expect(round([placed.rect[2] - placed.rect[0], placed.rect[3] - placed.rect[1]])).toEqual([
        160, 40,
      ]);
      // Its own frame's corners, turned into place, land on the box as read.
      const view = readerView(PAGE, turn);
      const drawn = MarkTurn.matrix(placed);
      const toPage = (p: { x: number; y: number }) => (drawn ? PageView.toView(drawn, p) : p);
      const [l, b, r, t] = placed.rect;
      const topLeft = PageView.toView(view, toPage({ x: l, y: t }));
      const topRight = PageView.toView(view, toPage({ x: r, y: t }));
      const bottomLeft = PageView.toView(view, toPage({ x: l, y: b }));
      const shown = (p: { x: number; y: number }) =>
        PageView.toView(view, PageReading.toPage(reading, p));
      expect(round([topLeft.x, topLeft.y])).toEqual(
        round(Object.values(shown({ x: 100, y: 240 }))),
      );
      expect(round([topRight.x, topRight.y])).toEqual(
        round(Object.values(shown({ x: 260, y: 240 }))),
      );
      expect(round([bottomLeft.x, bottomLeft.y])).toEqual(
        round(Object.values(shown({ x: 100, y: 200 }))),
      );
    },
  );

  it.each([0, 90, 180, 270] as const)(
    'takes a page box as it reads on a page turned %i',
    (turn) => {
      const reading = PageReading.of(PAGE, turn);
      const field: Box = [100, 200, 300, 250];
      const asRead = PageReading.boxAsRead(reading, field);
      const sideways = turn === 90 || turn === 270;
      expect(round([asRead[2] - asRead[0], asRead[3] - asRead[1]])).toEqual(
        sideways ? [50, 200] : [200, 50],
      );
      const back = PageReading.placed(reading, asRead);
      expect(round(MarkTurn.shownBox(back.rect, back.turn))).toEqual(field);
    },
  );

  it.each([0, 90, 180, 270] as const)(
    'gives a box as it reads back to the page turned %i',
    (turn) => {
      const reading = PageReading.of(PAGE, turn);
      const field: Box = [100, 200, 300, 250];
      expect(round(PageReading.boxOnPage(reading, PageReading.boxAsRead(reading, field)))).toEqual(
        field,
      );
    },
  );

  it('reads an angle as the page reads it, and gives it back to the page', () => {
    expect(PageReading.angleAsRead(90, 90)).toBeUndefined();
    expect(PageReading.angleAsRead(90, undefined)).toBe(270);
    expect(PageReading.angleAsRead(90, 135)).toBe(45);
    expect(PageReading.angleOnPage(90, undefined)).toBe(90);
    expect(PageReading.angleOnPage(90, 270)).toBeUndefined();
    expect(PageReading.angleOnPage(0, 30)).toBe(30);
  });

  it('draws in reading space through the matrix it composes after a view', () => {
    const reading = PageReading.of(PAGE, 270);
    const view = readerView(PAGE, 270);
    const composed = PageReading.viewOf(reading, view);
    const p = { x: 50, y: 60 };
    const direct = PageView.toView(view, PageReading.toPage(reading, p));
    const through = PageView.toView(composed, p);
    expect(round([through.x, through.y])).toEqual(round([direct.x, direct.y]));
  });
});
