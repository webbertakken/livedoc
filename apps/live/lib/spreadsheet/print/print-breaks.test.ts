// docs/specs/029-sheets/files-and-print.md "Set Custom Page Breaks", D598.
import { describe, expect, it } from 'vitest';
import { breakLines, breakSeams, movedBreak, nearestLine } from './print-breaks';

// Rows 0 to 9 shown but 4, each 10 px; pages of rows 0-3, 5-7 and 8-9.
const bands = [
  [0, 1, 2, 3],
  [5, 6, 7],
  [8, 9],
];
const lines = breakLines(bands, () => 10);

describe('breakSeams', () => {
  it('draws a seam before each band but the first, custom where a break starts it', () => {
    const seams = breakSeams(bands, lines, new Set([4]));
    expect(seams).toEqual([
      { at: 5, after: 3, offset: 40, custom: true, least: 1, most: 6 },
      { at: 8, after: 7, offset: 70, custom: false, least: 5, most: 8 },
    ]);
    expect(
      breakSeams(
        [[0, 1]],
        breakLines([[0, 1]], () => 10),
        new Set(),
      ),
    ).toEqual([]);
  });
});

describe('nearestLine', () => {
  it('takes the nearest leading edge within the seam’s room', () => {
    const seam = { least: 1, most: 6 };
    expect(nearestLine(lines, seam, 24)).toBe(2);
    expect(nearestLine(lines, seam, 26)).toBe(3);
    expect(nearestLine(lines, seam, -50)).toBe(1);
    expect(nearestLine(lines, seam, 500)).toBe(6);
  });
});

describe('movedBreak', () => {
  const ids = Array.from({ length: 10 }, (_, i) => `r${i}`);
  it('moves the break that started the band, keeps the others in the sheet’s order', () => {
    const seam = { at: 5, after: 3 };
    expect(movedBreak(ids, ['r8', 'r4'], seam, 2)).toEqual(['r2', 'r8']);
  });

  it('makes an automatic break custom where it lands, and lets ids no longer on the sheet go', () => {
    expect(movedBreak(ids, ['gone', 'r4'], { at: 8, after: 7 }, 9)).toEqual(['r4', 'r9']);
  });
});
