// organising-pages.md "Deleting, extracting and replacing": the content fitted to the page as shown, centred, upright.
import { describe, expect, it } from 'vitest';
import { ContentFit } from './content-fit';
import type { PageMatrix } from './engine-contract';

const apply = ([a, b, c, d, e, f]: PageMatrix, [x, y]: readonly [number, number]) => [
  a * x + c * y + e,
  b * x + d * y + f,
];

const close = (got: number[], want: number[]) =>
  got.forEach((value, at) => expect(value).toBeCloseTo(want[at]!, 6));

describe('ContentFit.matrix', () => {
  it('draws a page of the same box as it is', () => {
    const box = [0, 0, 595, 842] as const;
    close([...ContentFit.matrix({ box, turn: 0 }, { box, turn: 0 })], [1, 0, 0, 1, 0, 0]);
  });

  it('fits a smaller page as large as fits whole, centred, its shape kept', () => {
    // A landscape 300 × 200 page onto a portrait 600 × 800 one: scaled 2, centred down.
    const fit = ContentFit.matrix(
      { box: [10, 20, 310, 220], turn: 0 },
      { box: [0, 0, 600, 800], turn: 0 },
    );
    close(apply(fit, [10, 20]), [0, 200]);
    close(apply(fit, [310, 220]), [600, 600]);
  });

  it('draws a turned page upright as it is shown', () => {
    // The other page, 200 × 100 turned clockwise, shows 100 × 200: its top-left corner (0, 100) shows top-right.
    const fit = ContentFit.matrix(
      { box: [0, 0, 200, 100], turn: 90 },
      { box: [0, 0, 100, 200], turn: 0 },
    );
    close(apply(fit, [0, 100]), [100, 200]);
    close(apply(fit, [0, 0]), [0, 200]);
    close(apply(fit, [200, 0]), [0, 0]);
  });

  it('draws upright on a page shown turned', () => {
    // The page, 200 × 100 in its own space, turned 270: it shows 100 × 200, its own top-right corner at top-left.
    // An upright 100 × 200 page fills it: its top-left corner lands on the page's own top-right.
    const fit = ContentFit.matrix(
      { box: [0, 0, 100, 200], turn: 0 },
      { box: [0, 0, 200, 100], turn: 270 },
    );
    close(apply(fit, [0, 200]), [200, 100]);
    close(apply(fit, [100, 0]), [0, 0]);
  });

  it('turns half way both ways alike', () => {
    const box = [0, 0, 400, 300] as const;
    const fit = ContentFit.matrix({ box, turn: 180 }, { box, turn: 180 });
    close([...fit], [1, 0, 0, 1, 0, 0]);
    const half = ContentFit.matrix({ box, turn: 0 }, { box, turn: 180 });
    close(apply(half, [0, 0]), [400, 300]);
  });

  it('fits a picture, its unit square drawn at its pixels’ shape', () => {
    // A 1200 × 800 picture onto A4: as wide as the page, centred down.
    const fit = ContentFit.picture(
      { width: 1200, height: 800 },
      { box: [0, 0, 595, 842], turn: 0 },
    );
    close(apply(fit, [0, 0]), [0, (842 - 595 * (800 / 1200)) / 2]);
    close(apply(fit, [1, 1]), [595, (842 + 595 * (800 / 1200)) / 2]);
  });
});
