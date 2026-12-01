// docs/specs/012-collaboration/review-surfaces.md "Comment threads": cards level with their anchors, stacked 8 px
// apart where they would overlap, the selected one level with its anchor.
import { describe, expect, it } from 'vitest';
import { stackCards } from './stack-cards';

describe('stackCards', () => {
  const card = (id: string, top: number, height = 50) => ({ id, top, height });

  it('keeps cards level with their stretches where they fit, and pushes overlapping ones down 8 px apart', () => {
    expect([...stackCards([card('a', 0), card('b', 20), card('c', 200)], null)]).toEqual([
      ['a', 0],
      ['b', 58],
      ['c', 200],
    ]);
  });

  it('sets the selected card level with its stretch, moving those above it up', () => {
    expect([...stackCards([card('a', 0), card('b', 20), card('c', 40)], 'b')]).toEqual([
      ['b', 20],
      ['c', 78],
      ['a', -38],
    ]);
  });

  it('stacks nothing for no cards, and from the first for a selection not among them', () => {
    expect(stackCards([], 'x').size).toBe(0);
    expect(stackCards([card('a', 5)], 'x').get('a')).toBe(5);
  });
});
