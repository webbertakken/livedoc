// redaction-and-protection.md "What applying does to the content": what of a tiling pattern's cell its redactions hide.
import { describe, expect, it } from 'vitest';
import type { Box } from './mark';
import { PatternTiles, type PatternCell } from './redaction-tiles';

const cell = (over: Partial<PatternCell> = {}): PatternCell => ({
  box: [0, 0, 10, 10],
  xStep: 10,
  yStep: 10,
  matrix: [1, 0, 0, 1, 0, 0],
  ...over,
});
const BOX: Box = [32, 41, 36, 45];

describe('PatternTiles.hidden', () => {
  it('moves a box back onto the cell where it stands first', () => {
    expect(PatternTiles.hidden(cell(), [BOX], { seen: [], all: [BOX] }, 64)).toEqual([
      [2, 1, 6, 5],
    ]);
  });

  it('goes by the pattern’s own matrix, turned and scaled', () => {
    const turned = cell({ matrix: [0, 2, -2, 0, 100, 0] });
    expect(PatternTiles.hidden(turned, [[42, 22, 44, 24]], { seen: [], all: [] }, 64)).toEqual([
      [82, 2, 84, 4],
    ]);
  });

  it('hides nothing where a repeat is seen in the open', () => {
    const painted = { seen: [[0, 0, 100, 100]] as const, all: [BOX] };
    expect(PatternTiles.hidden(cell(), [BOX], painted, 64)).toEqual([]);
  });

  it('hides only the parts no repeat shows, where no repeat is seen whole', () => {
    // Two repeats, a box over the right of each: only what lies right of 5 in both is seen nowhere.
    const all: Box[] = [
      [5, 0, 10, 10],
      [12, 0, 20, 10],
    ];
    const painted = { seen: [[0, 0, 20, 10]] as const, all };
    expect(PatternTiles.hidden(cell(), all, painted, 64)).toEqual([
      [5, 0, 10, 10],
      [2, 0, 10, 10],
    ]);
  });

  it('gives up where too many repeats meet a box, or the cell has no steps', () => {
    const none = { seen: [], all: [] };
    expect(PatternTiles.hidden(cell(), [[0, 0, 200, 200]], none, 64)).toBeNull();
    expect(PatternTiles.hidden(cell({ xStep: 0 }), [BOX], none, 64)).toBeNull();
  });
});

describe('PatternTiles.repeats', () => {
  it('says whether more than one repeat is painted', () => {
    expect(PatternTiles.repeats(cell(), [1, 1, 9, 9])).toBe(false);
    expect(PatternTiles.repeats(cell(), [1, 1, 19, 9])).toBe(true);
    expect(PatternTiles.repeats(cell(), [0, 0, 500, 500])).toBe(true);
    expect(PatternTiles.repeats(cell({ yStep: 0 }), [1, 1, 9, 9])).toBe(true);
  });
});
