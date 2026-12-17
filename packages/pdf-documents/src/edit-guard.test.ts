import { describe, expect, it } from 'vitest';
import type { PageBitmap } from './engine-contract';
import { PdfEditGuard } from './edit-guard';
import { PageText } from './page-text';

// editing-text.md "Guards": the page drawn before and after its regeneration differs only within the edited boxes'
// new lines, and the written page reads back every character each box draws.

const SIDE = 100;
// Page space to view space for a page 100 points square, drawn at one pixel a point.
const MATRIX = [1, 0, 0, -1, 0, SIDE] as const;

function bitmap(paint: (x: number, y: number) => number = () => 255): PageBitmap {
  const rgba = new Uint8ClampedArray(SIDE * SIDE * 4);
  for (let y = 0; y < SIDE; y += 1)
    for (let x = 0; x < SIDE; x += 1) {
      const at = (y * SIDE + x) * 4;
      rgba.fill(paint(x, y), at, at + 3);
      rgba[at + 3] = 255;
    }
  return { width: SIDE, height: SIDE, rgba, toView: [...MATRIX] };
}

// A box's new lines from (10, 10) to (60, 30) in page space, upright.
const BOX = { left: 10, bottom: 10, right: 60, top: 30, angle: 0 };

describe('the pictures before and after', () => {
  it('finds nothing where the pictures agree, or differ only within the new lines or by anti-aliasing', () => {
    expect(PdfEditGuard.differing(bitmap(), bitmap(), [BOX])).toBe(0);
    // Inside the box (view y 70 to 90), and a channel off by less than the delta outside it.
    const after = bitmap((x, y) => (x > 12 && x < 58 && y > 72 && y < 88 ? 0 : 240));
    expect(PdfEditGuard.differing(bitmap(), after, [BOX])).toBe(0);
  });

  it('answers the share of the page’s pixels that differ outside the new lines', () => {
    const after = bitmap((_x, y) => (y < 10 ? 0 : 255));
    expect(PdfEditGuard.differing(bitmap(), after, [BOX])).toBeCloseTo(0.1);
    expect(PdfEditGuard.fails(0.1)).toBe(true);
    expect(PdfEditGuard.fails(0)).toBe(false);
  });

  it('takes the margin past the bounds as within them, and a box at an angle along its own sides', () => {
    // A pixel just past the box's left edge, within the margin, is not compared.
    const edge = bitmap((x, y) => (x === 9 && y === 80 ? 0 : 255));
    expect(PdfEditGuard.differing(bitmap(), edge, [BOX])).toBe(0);
    // Turned a quarter anticlockwise, its frame's x is the page's y and its y the page's x turned back: the same place.
    const turned = { left: 10, bottom: -60, right: 30, top: -10, angle: 90 };
    const inside = bitmap((x, y) => (x > 12 && x < 58 && y > 72 && y < 88 ? 0 : 255));
    expect(PdfEditGuard.differing(bitmap(), inside, [turned])).toBe(0);
    expect(PdfEditGuard.differing(bitmap(), inside, [{ ...turned, angle: 0 }])).toBeGreaterThan(0);
  });

  it('takes pictures of different sizes as wholly different', () => {
    const small = { ...bitmap(), width: 50 };
    expect(PdfEditGuard.differing(bitmap(), small, [BOX])).toBe(1);
  });
});

/** The page's text: each character with a box of its own along a line from `x` at height `y`. */
function textAt(text: string, x: number, y: number): PageText {
  const codes = [...text].map((each) => each.codePointAt(0)!);
  const boxes = [...text].flatMap((_each, at) => [x + at * 4, y, x + at * 4 + 3, y + 8]);
  return PageText.of(codes, boxes);
}

describe('the text read back', () => {
  const drawn = { ...BOX, text: 'Hello there' };

  it('holds every character the box draws, whitespace aside and in any order', () => {
    expect(PdfEditGuard.readsBack(textAt('Hello there', 12, 15), [drawn])).toBe(true);
    expect(PdfEditGuard.readsBack(textAt('ereht olleH', 12, 15), [drawn])).toBe(true);
    // Text the box now overlaps may lie there too.
    expect(PdfEditGuard.readsBack(textAt('Hello there too', 12, 15), [drawn])).toBe(true);
  });

  it('fails where a character is missing, or lies outside the box', () => {
    expect(PdfEditGuard.readsBack(textAt('Hello ther', 12, 15), [drawn])).toBe(false);
    expect(PdfEditGuard.readsBack(textAt('Hello there', 12, 60), [drawn])).toBe(false);
  });

  it('reads a ligature or a compatibility form as its letters', () => {
    expect(PdfEditGuard.readsBack(textAt('\ufb01ne', 12, 15), [{ ...BOX, text: 'fine' }])).toBe(
      true,
    );
  });
});
