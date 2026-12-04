import { describe, expect, it } from 'vitest';
import { likeness } from './likeness';

// docs/specs/027-repositories/native-files.md "Renames and moves", How alike: the characters of the paragraphs both
// hold, each counting its length and one for its break, over those of the larger text.

describe('likeness', () => {
  it('is 1 for the same text and 0 for texts sharing no paragraph', () => {
    expect(likeness(['One', 'Two'], ['One', 'Two'])).toBe(1);
    expect(likeness(['One'], ['Two'])).toBe(0);
    expect(likeness([], [])).toBe(1);
    expect(likeness([], ['One'])).toBe(0);
  });

  it('weighs each shared paragraph by its length and break, over the larger side', () => {
    // Shared: "abc" (4); the file adds "defg" (5): 4 / 9.
    expect(likeness(['abc'], ['abc', 'defg'])).toBeCloseTo(4 / 9);
    expect(likeness(['abc', 'defg'], ['abc'])).toBeCloseTo(4 / 9);
  });

  it('counts a repeated paragraph as often as both sides hold it, in any order', () => {
    expect(likeness(['a', 'a', 'b'], ['b', 'a'])).toBeCloseTo(4 / 6);
  });
});
