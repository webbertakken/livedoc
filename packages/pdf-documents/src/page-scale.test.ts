// docs/specs/035-pdf-documents/organising-pages.md "Scaling a page's content": one number both ways and a move, in the
// page's own space, whatever its turn; fitted to a new page and centred, or shrunk within the page as shown.
import { describe, expect, it } from 'vitest';
import type { Box } from './mark';
import { PageScale } from './page-scale';

const A4: Box = [0, 0, 595.28, 841.89];
const near = (box: Box) => box.map((side) => Math.round(side * 100) / 100);

describe('PageScale.fit', () => {
  it('scales by the side that fits least, centred on the page it was', () => {
    const to = PageScale.fit(A4, [419.53, 595.28], 0)!;
    expect(to.scale).toBeCloseTo(419.53 / 595.28, 5);
    const content = PageScale.boxTo(to, A4);
    expect(content[0]).toBeCloseTo(to.box![0], 2);
    expect(content[2]).toBeCloseTo(to.box![2], 2);
    // White above and below, alike.
    expect(content[1] - to.box![1]).toBeCloseTo(to.box![3] - content[3], 6);
    expect(content[1]).toBeGreaterThan(to.box![1]);
  });

  it('enlarges to a larger page', () => {
    const to = PageScale.fit(A4, [841.89, 1190.55], 0)!;
    expect(to.scale).toBeCloseTo(1.414, 3);
  });

  it.each([90, 270] as const)('fits a page turned %i by its size as shown', (turn) => {
    // Shown 800 across and 600 down; asked half of it, as shown.
    const to = PageScale.fit([0, 0, 600, 800], [400, 300], turn)!;
    expect(to.scale).toBe(0.5);
    expect(near(to.box!)).toEqual([150, 200, 450, 600]);
    expect(near(PageScale.boxTo(to, [0, 0, 600, 800]))).toEqual([150, 200, 450, 600]);
  });

  it('is none for a side out of a page’s bounds', () => {
    expect(PageScale.fit(A4, [1, 100], 0)).toBeNull();
  });
});

describe('PageScale.shrunk', () => {
  const box: Box = [10, 20, 610, 820];

  // Shown a tenth in from the left and an eighth of what is left over from the top.
  it.each([
    [0, [70, 160, 550, 800]],
    // Turned a quarter, the page's left edge is shown at the top and its bottom edge at the left.
    [90, [25, 100, 505, 740]],
    [180, [70, 40, 550, 680]],
    [270, [115, 100, 595, 740]],
  ] as const)('stands the content where the page as shown, turned %i, has it', (turn, own) => {
    const [width, height] = PageScale.shownSize({ box, turn });
    const to = PageScale.shrunk({ box, turn }, { scale: 0.8, left: width / 10, top: height / 40 });
    expect(to.box).toBeNull();
    expect(near(PageScale.boxTo(to, box))).toEqual(own);
  });
});

describe('PageScale.changesNothing', () => {
  it('knows a page that would come out as it is', () => {
    expect(PageScale.changesNothing(PageScale.fit(A4, [595.28, 841.89], 0)!, A4)).toBe(true);
    expect(PageScale.changesNothing(PageScale.fit(A4, [700, 841.89], 0)!, A4)).toBe(false);
    expect(PageScale.changesNothing({ scale: 1, x: 0, y: 0, box: null }, A4)).toBe(true);
    expect(PageScale.changesNothing({ scale: 0.9, x: 0, y: 0, box: null }, A4)).toBe(false);
  });
});
