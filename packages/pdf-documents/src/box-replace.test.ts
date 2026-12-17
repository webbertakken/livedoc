// docs/specs/035-pdf-documents/editing-text.md "Find and replace": what a box's words hold of a query, as Find reads
// them, and each match replaced in the look and the format of the first character it replaces.
import { describe, expect, it } from 'vitest';
import { BoxReplace } from './box-replace';
import { BoxText } from './box-text';

const words = BoxText.of([
  { text: 'The cat sat. ', look: 1 },
  { text: 'Cat', look: 2, format: { bold: true } },
  { text: ' naps.', look: 1 },
]);

describe('BoxReplace', () => {
  it('finds a query in a box as Find does, in either case unless asked', () => {
    expect(BoxReplace.spans(words, 'cat')).toEqual([
      [4, 7],
      [13, 16],
    ]);
    expect(BoxReplace.spans(words, 'cat', { matchCase: true })).toEqual([[4, 7]]);
    expect(BoxReplace.spans(words, 'at', { wholeWords: true })).toEqual([]);
    expect(BoxReplace.spans(words, '  ')).toEqual([]);
  });

  it('replaces each match in the look and the format of its first character', () => {
    const replaced = BoxReplace.put(words, BoxReplace.spans(words, 'cat'), 'dog');
    expect(replaced).toEqual([
      { text: 'The dog sat. ', look: 1 },
      { text: 'dog', look: 2, format: { bold: true } },
      { text: ' naps.', look: 1 },
    ]);
  });

  it('takes the look of the first character replaced, never the one before it', () => {
    const across = BoxText.of([
      { text: 'ab', look: 1 },
      { text: 'cd', look: 2 },
    ]);
    expect(BoxReplace.put(across, [[2, 4]], 'XY')).toEqual([
      { text: 'ab', look: 1 },
      { text: 'XY', look: 2 },
    ]);
    expect(BoxReplace.put(across, [[1, 3]], 'Z')).toEqual([
      { text: 'aZ', look: 1 },
      { text: 'd', look: 2 },
    ]);
  });

  it('replaces with nothing, and leaves words without matches as they are', () => {
    expect(BoxText.plain(BoxReplace.put(words, BoxReplace.spans(words, 'cat'), ''))).toBe(
      'The  sat.  naps.',
    );
    expect(BoxReplace.put(words, [], 'dog')).toBe(words);
  });

  it('counts the characters a replacement leaves', () => {
    expect(BoxReplace.length(words)).toBe(BoxText.plain(words).length);
  });
});
