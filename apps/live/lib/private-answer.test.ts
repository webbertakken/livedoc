import { describe, expect, it } from 'vitest';
import type { ShapeElement } from '@livedoc/document';
import { overPrivateAnswer } from './private-answer';

// docs/specs/012-collaboration/unsigned-contributions.md "The pointer"
const card = (over: Partial<ShapeElement>): ShapeElement => ({
  id: 'c',
  type: 'shape',
  shape: 'estimate',
  x: 100,
  y: 100,
  width: 200,
  height: 100,
  ...over,
});
const inside = { x: 150, y: 150 };

describe('overPrivateAnswer', () => {
  it.each([
    ['an estimate card before its reveal', {}, true],
    ['a revealed estimate card', { responsesRevealed: true }, false],
    ['a closed idea box', { shape: 'idea-box' }, true],
    [
      'an open idea box, whose field still says Anonymous',
      { shape: 'idea-box', ideasRevealed: true },
      true,
    ],
    ['a temperature check, which shows its answers', { shape: 'temperature' }, false],
  ] as const)('over %s: %o %s', (_what, over, hidden) => {
    expect(overPrivateAnswer([card(over)], inside)).toBe(hidden);
  });

  it('is over the element alone, its edge included', () => {
    expect(overPrivateAnswer([card({})], { x: 100, y: 200 })).toBe(true);
    expect(overPrivateAnswer([card({})], { x: 99, y: 150 })).toBe(false);
    expect(overPrivateAnswer([], inside)).toBe(false);
  });
});
