import { describe, expect, it } from 'vitest';
import { PDF_FILL_BOX_MAX_PT, PDF_TEXT_PADDING_PT } from './limits';
import { Mark, type Box, type Quad } from './mark';
import { MarkReshape } from './mark-reshape';
import { MarkTurn } from './mark-turn';
import { PageReading } from './page-reading';
import { PageName } from './page-name';
import { TypedLayout } from './typed-layout';

const BASE = {
  page: PageName.parse('p:1')!,
  colour: '#ff0000',
  opacity: 1,
  author: 'Ada',
  createdAt: 1,
};
const QUAD: Quad = [100, 716, 200, 716, 100, 700, 200, 700];
const highlight = Mark.highlight({ ...BASE, id: 'h', quads: [QUAD], text: 'x' })!;
const drawing = Mark.drawing({ ...BASE, id: 'd', strokes: [[10, 10, 20, 30]], width: 2 })!;
const arrow = Mark.line('arrow', { ...BASE, id: 'l', line: [10, 10, 50, 60], width: 2 })!;
const ellipse = Mark.shape('ellipse', { ...BASE, id: 'e', rect: [100, 100, 200, 150], width: 2 })!;
const text = Mark.text({ ...BASE, id: 't', rect: [300, 300, 400, 330], words: 'Hi', size: 12 })!;
const callout = Mark.callout({
  ...BASE,
  id: 'c',
  rect: [300, 300, 400, 330],
  words: 'Hi',
  size: 12,
  callout: [250, 250, 288, 315, 300, 315],
})!;
const stamp = Mark.stamp({
  ...BASE,
  id: 's',
  rect: [10, 700, 110, 740],
  stamp: 'approved',
  lines: ['APPROVED'],
})!;

const BOX = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

describe('MarkReshape', () => {
  // marks.md "Changing a mark": Handles.
  it('gives each kind its handles, a text mark none', () => {
    expect(MarkReshape.handles(highlight)).toEqual([]);
    expect(MarkReshape.handles(arrow)).toEqual(['start', 'end']);
    expect(MarkReshape.handles(ellipse)).toEqual(BOX);
    expect(MarkReshape.handles(drawing)).toEqual(BOX);
    expect(MarkReshape.handles(stamp)).toEqual(BOX);
    expect(MarkReshape.handles(callout)).toEqual([...BOX, 'tip', 'knee']);
  });

  it('answers the box a box handle sizes: a rect, or a Drawing’s bounds; none for a line', () => {
    expect(MarkReshape.box(ellipse)).toEqual([100, 100, 200, 150]);
    expect(MarkReshape.box(callout)).toEqual([300, 300, 400, 330]);
    expect(MarkReshape.box(drawing)).toEqual([10, 10, 20, 30]);
    expect(MarkReshape.box(arrow)).toBeNull();
    expect(MarkReshape.box(highlight)).toBeNull();
  });

  // "What a box's new size does": lines stretch with it, their width kept.
  it('stretches a shape, a stamp and a Drawing into the new box', () => {
    expect(MarkReshape.reboxed(ellipse, [100, 100, 300, 200])).toEqual({
      rect: [100, 100, 300, 200],
    });
    expect(MarkReshape.reboxed(stamp, [0, 600, 200, 700])).toEqual({ rect: [0, 600, 200, 700] });
    expect(MarkReshape.reboxed(drawing, [10, 10, 30, 70])).toEqual({ strokes: [[10, 10, 30, 70]] });
    expect(MarkReshape.reboxed(arrow, [0, 0, 1, 1])).toBeNull();
  });

  it('stretches a Drawing with no width or height along the other way alone', () => {
    const flat = Mark.drawing({ ...BASE, id: 'f', strokes: [[10, 10, 30, 10]], width: 2 })!;
    expect(MarkReshape.reboxed(flat, [10, 5, 50, 5])).toEqual({ strokes: [[10, 5, 50, 5]] });
  });

  // A Text's words wrap at the new width; its box is never lower than its words, growing down.
  it('keeps a Text at least one character wide and as high as its words', () => {
    const narrow = MarkReshape.reboxed(text, [300, 320, 301, 330]) as { rect: readonly number[] };
    const least = 12 + 2 * PDF_TEXT_PADDING_PT;
    expect(narrow.rect[2]! - narrow.rect[0]!).toBe(least);
    const lines = TypedLayout.lines('Hi', 12, least).length;
    expect(narrow.rect[3]).toBe(330);
    expect(narrow.rect[3]! - narrow.rect[1]!).toBeCloseTo(TypedLayout.height(lines, 12), 9);
    expect(MarkReshape.reboxed(text, [300, 200, 500, 330])).toEqual({ rect: [300, 200, 500, 330] });
  });

  // A Callout's line runs again to the side facing its tip.
  it('runs a Callout’s line again to its new box', () => {
    expect(MarkReshape.reboxed(callout, [320, 280, 420, 330])).toEqual({
      rect: [320, 280, 420, 330],
      callout: TypedLayout.calloutLine({ x: 250, y: 250 }, [320, 280, 420, 330]),
    });
  });

  // marks.md "Changing a mark": what a new size does.
  describe('sized', () => {
    const PAGE = [0, 0, 612, 792] as const;

    it('wraps the words again at the box’s width, growing down and never shrinking', () => {
      const long = Mark.text({
        ...BASE,
        id: 'w',
        rect: [300, 300, 360, 330],
        words: 'Hello there',
        size: 10,
      })!;
      const larger = MarkReshape.sized(long, 24, PAGE) as { rect: readonly number[] };
      const lines = TypedLayout.lines('Hello there', 24, 60).length;
      expect(larger.rect[0]).toBe(300);
      expect(larger.rect[2]).toBe(360);
      expect(larger.rect[3]).toBe(330);
      expect(larger.rect[3]! - larger.rect[1]!).toBeCloseTo(TypedLayout.height(lines, 24), 9);
      expect(MarkReshape.sized(long, 4, PAGE)).toEqual({ rect: [300, 300, 360, 330] });
    });

    it('widens a box to one character at the least', () => {
      const thin = Mark.text({
        ...BASE,
        id: 'n',
        rect: [300, 300, 310, 330],
        words: 'H',
        size: 4,
      })!;
      const sized = MarkReshape.sized(thin, 40, PAGE) as { rect: readonly number[] };
      expect(sized.rect[2]! - sized.rect[0]!).toBe(40 + 2 * PDF_TEXT_PADDING_PT);
    });

    it('moves a box that would grow past the page’s foot up onto it', () => {
      const low = Mark.text({
        ...BASE,
        id: 'f',
        rect: [300, 2, 400, 32],
        words: 'Hello there you',
        size: 12,
      })!;
      const sized = MarkReshape.sized(low, 48, PAGE) as { rect: readonly number[] };
      expect(sized.rect[1]).toBe(0);
      expect(sized.rect[3]! - sized.rect[1]!).toBeGreaterThan(30);
    });

    // marks.md "On a page the file turns": a Text grows down the page as it reads, and is moved up onto it from its foot.
    it.each([90, 180, 270])(
      'holds a Text standing at its page’s turn on the page as it reads: %i',
      (turn) => {
        const reading = PageReading.of(PAGE, turn);
        const [left, bottom] = PageReading.box(reading);
        const low = Mark.text({
          ...BASE,
          id: 'f',
          ...PageReading.placed(reading, [left + 300, bottom + 2, left + 400, bottom + 32]),
          words: 'Hello there you',
          size: 12,
        })!;
        const sized = MarkReshape.sized(low, 48, PAGE) as { rect: Box };
        const asRead = PageReading.boxAsRead(reading, MarkTurn.shownBox(sized.rect, low.turn));
        expect(asRead[1]).toBeCloseTo(bottom, 6);
        expect(asRead[3] - asRead[1]).toBeGreaterThan(30);
        expect(asRead[0]).toBeCloseTo(left + 300, 6);
      },
    );

    // marks.md "Changing a mark": what a new font does is what a new size does.
    it('wraps the words in the mark’s own font', () => {
      const mono = Mark.text({
        ...BASE,
        id: 'm',
        rect: [300, 300, 380, 310],
        words: 'iiii iiii iiii iiii',
        size: 10,
        font: 'Roboto Mono',
      })!;
      const lines = TypedLayout.lines(mono.words, 10, 80, 'Roboto Mono').length;
      expect(lines).toBeGreaterThan(TypedLayout.lines(mono.words, 10, 80).length);
      const sized = MarkReshape.sized(mono, 10, PAGE) as { rect: readonly number[] };
      expect(sized.rect[3]! - sized.rect[1]!).toBeCloseTo(TypedLayout.height(lines, 10), 9);
    });

    it('runs a Callout’s line again to the side facing its tip', () => {
      const sized = MarkReshape.sized(callout, 30, PAGE) as {
        rect: readonly [number, number, number, number];
        callout: readonly number[];
      };
      expect(sized.callout).toEqual(TypedLayout.calloutLine({ x: 250, y: 250 }, sized.rect));
    });
  });

  // A line's end, a Callout's tip and knee.
  it('places and moves a point handle', () => {
    expect(MarkReshape.at(arrow, 'start')).toEqual({ x: 10, y: 10 });
    expect(MarkReshape.at(arrow, 'end')).toEqual({ x: 50, y: 60 });
    expect(MarkReshape.at(callout, 'tip')).toEqual({ x: 250, y: 250 });
    expect(MarkReshape.at(callout, 'knee')).toEqual({ x: 288, y: 315 });
    expect(MarkReshape.at(ellipse, 'nw')).toBeNull();
    expect(MarkReshape.pointed(arrow, 'start', { x: 0, y: 5 })).toEqual({ line: [0, 5, 50, 60] });
    expect(MarkReshape.pointed(arrow, 'end', { x: 70, y: 80 })).toEqual({ line: [10, 10, 70, 80] });
    expect(MarkReshape.pointed(callout, 'tip', { x: 500, y: 250 })).toEqual({
      rect: callout.rect,
      callout: TypedLayout.calloutLine({ x: 500, y: 250 }, callout.rect),
    });
    expect(MarkReshape.pointed(callout, 'knee', { x: 280, y: 330 })).toEqual({
      rect: callout.rect,
      callout: [250, 250, 280, 330, 300, 315],
    });
    expect(MarkReshape.pointed(ellipse, 'tip', { x: 1, y: 1 })).toBeNull();
    expect(MarkReshape.pointed(arrow, 'tip', { x: 1, y: 1 })).toBeNull();
  });
});

// marks.md "Changing a mark": a Polygon's, a Cloud's and Connected lines' corners are their handles.
describe('MarkReshape, a shape of corners', () => {
  const cloud = Mark.poly('cloud', {
    ...BASE,
    id: 'q',
    corners: [10, 10, 110, 10, 60, 90],
    width: 2,
  })!;

  it('gives a handle at each corner, and sizes its corners’ box', () => {
    expect(MarkReshape.handles(cloud)).toEqual(['corner-0', 'corner-1', 'corner-2']);
    expect(MarkReshape.box(cloud)).toEqual([10, 10, 110, 90]);
    expect(MarkReshape.reboxed(cloud, [10, 10, 210, 170])).toEqual({
      corners: [10, 10, 210, 10, 110, 170],
    });
  });

  it('places and moves a corner alone', () => {
    expect(MarkReshape.at(cloud, 'corner-1')).toEqual({ x: 110, y: 10 });
    expect(MarkReshape.at(cloud, 'corner-3')).toBeNull();
    expect(MarkReshape.at(arrow, 'corner-0')).toBeNull();
    expect(MarkReshape.pointed(cloud, 'corner-2', { x: 70, y: 120 })).toEqual({
      corners: [10, 10, 110, 10, 70, 120],
    });
    expect(MarkReshape.pointed(cloud, 'corner-9', { x: 1, y: 1 })).toBeNull();
  });
});

// fields.md "Comb spacing": a combed Text has only its right handle, which sets its comb; a new size keeps the comb,
// held so no two letters meet.
describe('MarkReshape, a combed Text', () => {
  const combed = Mark.text({
    ...BASE,
    id: 'c',
    rect: [100, 500, 145, 520],
    words: 'abc',
    size: 10,
    comb: 15,
  })!;

  it('has only its right handle', () => {
    expect(MarkReshape.handles(combed)).toEqual(['e']);
  });

  it('shares the width to the handle among its letters, keeping its left, top and height', () => {
    expect(MarkReshape.reboxed(combed, [100, 500, 160, 520])).toEqual({
      rect: [100, 500, 160, 520],
      comb: 20,
    });
  });

  it('holds the comb between its widest letter and PDF_FILL_BOX_MAX_PT', () => {
    const narrow = MarkReshape.reboxed(combed, [100, 500, 101, 520]) as { comb: number };
    expect(narrow.comb).toBeCloseTo(TypedLayout.combHeld('abc', 10, 0), 6);
    const wide = MarkReshape.reboxed(combed, [100, 500, 1000, 520]);
    expect(wide).toEqual({
      rect: [100, 500, 100 + 3 * PDF_FILL_BOX_MAX_PT, 520],
      comb: PDF_FILL_BOX_MAX_PT,
    });
  });

  it('keeps its comb at a new size, its box as wide as its cells and as high as its lines', () => {
    const page = [0, 0, 600, 800] as const;
    expect(MarkReshape.sized({ ...combed, words: 'ab\ncd' }, 12, page)).toEqual({
      rect: [100, 520 - TypedLayout.height(2, 12), 130, 520],
      comb: 15,
    });
  });
});
