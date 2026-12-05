import { describe, expect, it } from 'vitest';
import { Mark, type Box, type StampMark } from './mark';
import { MarkHit } from './mark-hit';
import { MarkReshape } from './mark-reshape';
import { MarkTurn } from './mark-turn';
import { PageName } from './page-name';

// marks.md "Changing a mark": Rotate. A stamp, a Text, a Rectangle and an Ellipse hold their angle; a Line, an Arrow, a
// Polygon, a Cloud and Connected lines turn their points; a Callout and a Drawing are left out.
const base = {
  page: PageName.ofObject(3),
  colour: '#188038',
  opacity: 1,
  author: 'Ada',
  createdAt: 1,
};
const stamp = (turn?: number, rect: Box = [100, 100, 160, 120]): StampMark =>
  Mark.stamp({
    ...base,
    id: 's',
    stamp: 'approved',
    rect,
    lines: ['APPROVED'],
    ...(turn ? { turn } : {}),
  })!;
const rectangle = (turn?: number) =>
  Mark.shape('rectangle', {
    ...base,
    id: 'r',
    rect: [100, 100, 200, 140],
    width: 2,
    ...(turn ? { turn } : {}),
  })!;
const PAGE: Box = [0, 0, 612, 792];
const close = (box: readonly number[], to: readonly number[], digits = 6) =>
  to.forEach((n, at) => expect(box[at]).toBeCloseTo(n, digits));
const cos30 = Math.cos(Math.PI / 6);

describe('a mark’s angle', () => {
  it('is whole degrees 0 to 359, upright as none', () => {
    expect(MarkTurn.normal(0)).toBeUndefined();
    expect(MarkTurn.normal(360)).toBeUndefined();
    expect(MarkTurn.normal(-90)).toBe(270);
    expect(MarkTurn.normal(29.6)).toBe(30);
    expect(MarkTurn.normal(725)).toBe(5);
  });

  it('snaps to the nearest 15°', () => {
    expect(MarkTurn.snap(37)).toBe(30);
    expect(MarkTurn.snap(38)).toBe(45);
    expect(MarkTurn.snap(-7)).toBeUndefined();
    expect(MarkTurn.snap(-8)).toBe(345);
    expect(MarkTurn.snap(359)).toBeUndefined();
  });

  it('steps a quarter each way from any angle, upright again after four', () => {
    expect(MarkTurn.next(undefined, 'counterclockwise')).toBe(90);
    expect(MarkTurn.next(undefined, 'clockwise')).toBe(270);
    expect(MarkTurn.next(90, 'clockwise')).toBeUndefined();
    expect(MarkTurn.next(30, 'clockwise')).toBe(300);
    expect(MarkTurn.next(300, 'counterclockwise')).toBe(30);
  });

  it('is held by the four boxed kinds; points stand at none', () => {
    expect(MarkTurn.angleOf(stamp(30))).toBe(30);
    expect(MarkTurn.angleOf(rectangle(45))).toBe(45);
    expect(MarkTurn.angleOf(rectangle())).toBe(0);
    const line = Mark.line('line', { ...base, id: 'l', line: [0, 0, 10, 0], width: 1 })!;
    expect(MarkTurn.angleOf(line)).toBe(0);
  });
});

describe('a turned box', () => {
  it('shows a quarter turn’s box with its sides swapped, and 30° as its turned bounds', () => {
    expect(Mark.bounds(stamp(90))).toEqual([120, 80, 140, 140]);
    expect(Mark.bounds(stamp(180))).toEqual([100, 100, 160, 120]);
    // 60 × 20 turned 30°: 60 cos + 20 sin wide, 60 sin + 20 cos high, about (130, 110).
    const wide = 60 * cos30 + 20 * 0.5;
    const high = 60 * 0.5 + 20 * cos30;
    close(Mark.bounds(stamp(30)), [130 - wide / 2, 110 - high / 2, 130 + wide / 2, 110 + high / 2]);
  });

  it('finds the upright box again from the box shown, and a square near 45°', () => {
    close(MarkTurn.uprightOf([120, 80, 140, 140], 90), [100, 100, 160, 120]);
    close(
      MarkTurn.uprightOf(MarkTurn.shownBox([100, 100, 160, 120], 30), 30),
      [100, 100, 160, 120],
    );
    close(
      MarkTurn.uprightOf(MarkTurn.shownBox([100, 100, 160, 120], 210), 210),
      [100, 100, 160, 120],
    );
    expect(MarkTurn.uprightOf([1, 2, 3, 4], undefined)).toEqual([1, 2, 3, 4]);
    // At 45° every box shows a square: read as a square of the shown width.
    const shown = MarkTurn.shownBox([100, 100, 160, 120], 45);
    const side = (shown[2] - shown[0]) / Math.SQRT2;
    close(MarkTurn.uprightOf(shown, 45), [
      130 - side / 2,
      110 - side / 2,
      130 + side / 2,
      110 + side / 2,
    ]);
    // Within 1° of it too: 134° reads a square across the shown width over |cos| + |sin|.
    const near = MarkTurn.shownBox([0, 0, 40, 10], 134);
    const across =
      Math.abs(Math.cos((134 * Math.PI) / 180)) + Math.abs(Math.sin((134 * Math.PI) / 180));
    const square = MarkTurn.uprightOf(near, 134);
    close(
      [square[2] - square[0], square[3] - square[1]],
      [(near[2] - near[0]) / across, (near[2] - near[0]) / across],
    );
  });

  it('turns its upright drawing into place by its matrix, none upright', () => {
    expect(MarkTurn.matrix(stamp())).toBeNull();
    const at = ([a, b, c, d, e, f]: readonly number[], x: number, y: number) => [
      a! * x + c! * y + e!,
      b! * x + d! * y + f!,
    ];
    const quarter = MarkTurn.matrix(stamp(90))!;
    // The upright right edge's middle turns up to the top of the box shown.
    expect(at(quarter, 160, 110)).toEqual([130, 140]);
    expect(at(quarter, 130, 110)).toEqual([130, 110]);
    const thirty = MarkTurn.matrix(stamp(30))!;
    close(thirty.slice(0, 4), [cos30, 0.5, -0.5, cos30]);
    close(at(thirty, 160, 110), [130 + 30 * cos30, 110 + 15]);
    const fortyFive = MarkTurn.matrix(stamp(45))!;
    close(at(fortyFive, 130, 120), [130 - 10 / Math.SQRT2, 110 + 10 / Math.SQRT2]);
  });
});

describe('a mark turned', () => {
  it('keeps a boxed mark’s upright box, takes the angle, and is moved back onto its page', () => {
    expect(MarkTurn.turned(stamp(), 270, PAGE)).toEqual({ turn: 270, rect: [100, 100, 160, 120] });
    expect(MarkTurn.turned(stamp(90), 0, PAGE)).toEqual({ rect: [100, 100, 160, 120] });
    // Near the foot, the turned box would leave the page: it moves up.
    expect(MarkTurn.turned(stamp(undefined, [100, 2, 160, 22]), 270, PAGE)).toEqual({
      turn: 270,
      rect: [100, 20, 160, 40],
    });
    expect(MarkTurn.turned(rectangle(), 30, PAGE)).toEqual({
      turn: 30,
      rect: [100, 100, 200, 140],
    });
  });

  it('turns a line’s and a polygon’s points about their middle, held on the page', () => {
    const line = Mark.line('arrow', { ...base, id: 'l', line: [100, 100, 140, 100], width: 1 })!;
    expect(MarkTurn.turned(line, 90, PAGE)).toEqual({ line: [120, 80, 120, 120] });
    const poly = Mark.poly('polygon', {
      ...base,
      id: 'p',
      corners: [0, 0, 40, 0, 40, 20],
      width: 1,
    })!;
    // Turned a quarter about (20, 10), it would reach x = 10 to 30 and y = -10 to 30: moved up onto the page.
    expect(MarkTurn.turned(poly, 90, PAGE)).toEqual({ corners: [30, 0, 30, 40, 10, 40] });
  });

  it('leaves a Callout and a Drawing as they are', () => {
    const drawing = Mark.drawing({ ...base, id: 'd', strokes: [[0, 0, 10, 10]], width: 1 })!;
    expect(MarkTurn.turned(drawing, 90, PAGE)).toBeNull();
    expect(Mark.turns(drawing)).toBeNull();
  });

  it('takes a page point into its own frame and back', () => {
    const turned = stamp(90);
    expect(MarkTurn.toFrame({ x: 130, y: 140 }, turned)).toEqual({ x: 160, y: 110 });
    expect(MarkTurn.fromFrame({ x: 160, y: 110 }, turned)).toEqual({ x: 130, y: 140 });
    expect(MarkTurn.toFrame({ x: 1, y: 2 }, stamp())).toEqual({ x: 1, y: 2 });
  });
});

describe('a turned mark changed', () => {
  it('is reached where it shows', () => {
    expect(MarkHit.at([stamp(90)], { x: 130, y: 135 }, 1)?.id).toBe('s');
    expect(MarkHit.at([stamp(90)], { x: 155, y: 110 }, 1)).toBeNull();
    // At 30° the upright box's right end has turned up: its corner at (160, 120) shows higher and left.
    const corner = MarkTurn.fromFrame({ x: 158, y: 118 }, stamp(30));
    expect(MarkHit.at([stamp(30)], corner, 1)?.id).toBe('s');
    expect(MarkHit.at([stamp(30)], { x: 158, y: 101 }, 1)).toBeNull();
    // A turned Rectangle by its line.
    const edge = MarkTurn.fromFrame({ x: 150, y: 140 }, rectangle(30));
    expect(MarkHit.at([rectangle(30)], edge, 1)?.id).toBe('r');
    expect(MarkHit.at([rectangle(30)], { x: 150, y: 120 }, 1)).toBeNull();
  });

  it('is resized in its own frame, its angle kept and the corner held where it shows', () => {
    const turned = rectangle(30);
    expect(MarkReshape.box(turned)).toEqual([100, 100, 200, 140]);
    // The south-west corner is held: dragging the north-east one out by 20 × 10 in the frame.
    const held = MarkTurn.fromFrame({ x: 100, y: 100 }, turned);
    const place = MarkReshape.reboxed(turned, [100, 100, 220, 150]) as { rect: Box };
    close([place.rect[2] - place.rect[0], place.rect[3] - place.rect[1]], [120, 50]);
    const after = { ...turned, ...place };
    const moved = MarkTurn.fromFrame({ x: place.rect[0], y: place.rect[1] }, after);
    close([moved.x, moved.y], [held.x, held.y]);
  });
});

// marks.md "On a page the file turns": a Callout's box and words stand at its page's turn; its line keeps its points.
describe('a Callout standing at its page’s turn', () => {
  const callout = (turn?: number) =>
    Mark.callout({
      ...base,
      id: 'c',
      rect: [200, 300, 300, 340],
      words: 'Look',
      size: 12,
      callout: [100, 320, 170, 320, 200, 320],
      ...(turn ? { turn } : {}),
    })!;

  it('holds its turn, yet is not turned by a person', () => {
    expect(callout(90).turn).toBe(90);
    expect(Mark.callout({ ...callout(), turn: 12.5 })).toBeNull();
    expect(MarkTurn.angleOf(callout(90))).toBe(90);
    expect(Mark.turns(callout(90))).toBeNull();
    expect(MarkTurn.turned(callout(90), 180, PAGE)).toBeNull();
  });

  it('is bounded by its box as it shows and its line', () => {
    // Turned a quarter about (250, 320), the box shows from (230, 270) to (270, 370).
    expect(Mark.bounds(callout(90))).toEqual([100, 270, 270, 370]);
  });

  it.each([0, 90, 180, 270])(
    'runs its line to the side facing its tip as the box shows, turned %i',
    (turn) => {
      const line = MarkTurn.calloutLine({ x: 100, y: 320 }, [200, 300, 300, 340], turn);
      expect(line.slice(0, 2)).toEqual([100, 320]);
      const [left, bottom, right, top] = MarkTurn.shownBox([200, 300, 300, 340], turn);
      // Its end lies on the middle of a side of the box as it shows, and its knee out from it.
      const [kneeX, kneeY, endX, endY] = line.slice(2) as [number, number, number, number];
      const onSide =
        ([left, right].includes(endX) && endY === 320) ||
        ([bottom, top].includes(endY) && endX === 250);
      expect(onSide).toBe(true);
      expect(kneeX < left || kneeX > right || kneeY < bottom || kneeY > top).toBe(true);
    },
  );

  it('keeps its tip when its box is resized in its frame', () => {
    const turned = callout(90);
    const place = MarkReshape.reboxed(turned, [200, 300, 320, 340]) as {
      callout: readonly number[];
    };
    expect(place.callout.slice(0, 2)).toEqual([100, 320]);
  });
});

describe('a Callout standing turned, reached', () => {
  it('is reached along its line and in its box as they show', () => {
    const turned = Mark.callout({
      ...base,
      id: 'c',
      rect: [200, 300, 300, 340],
      words: 'Look',
      size: 12,
      callout: [100, 320, 170, 320, 230, 320],
      turn: 90,
    })!;
    // On its line, far from the box.
    expect(MarkHit.at([turned], { x: 120, y: 320 }, 2)?.id).toBe('c');
    // In its box as it shows (x 230 to 270, y 270 to 370), outside the box upright.
    expect(MarkHit.at([turned], { x: 250, y: 365 }, 2)?.id).toBe('c');
    expect(MarkHit.at([turned], { x: 290, y: 320 }, 2)).toBeNull();
  });
});

// marks.md "On a page the file turns": a Note's, an Insert text's and a Pinned file's glyph stands at its page's turn,
// about its box's middle; none is turned by a person.
describe('a glyph standing at its page’s turn', () => {
  const glyphs = (turn?: number) => [
    Mark.note({ ...base, id: 'n', rect: [100, 100, 124, 124], ...(turn ? { turn } : {}) })!,
    Mark.insert({
      ...base,
      id: 'i',
      rect: [100, 100, 106, 112],
      text: 'word',
      ...(turn ? { turn } : {}),
    })!,
    Mark.pinned({
      ...base,
      id: 'p',
      rect: [100, 100, 124, 124],
      file: { key: 'ab'.repeat(32) as never, name: 'a.txt', size: 1, type: 'text/plain' },
      ...(turn ? { turn } : {}),
    })!,
  ];

  it.each([90, 180, 270])('holds its turn, yet is not turned by a person: %i', (turn) => {
    for (const glyph of glyphs(turn)) {
      expect(glyph).toHaveProperty('turn', turn);
      expect(MarkTurn.angleOf(glyph)).toBe(turn);
      expect(Mark.turns(glyph)).toBeNull();
    }
    expect(glyphs().every((glyph) => !('turn' in glyph))).toBe(true);
  });

  it('is bounded and reached by its box as it shows', () => {
    const [, insert] = glyphs(90);
    // Turned a quarter about (103, 106), the caret's box shows 12 wide and 6 high.
    expect(Mark.bounds(insert!)).toEqual([97, 103, 109, 109]);
    expect(MarkHit.at([insert!], { x: 98, y: 106 }, 0)?.id).toBe('i');
  });
});
