import { describe, expect, it } from 'vitest';
import { BoxText } from './box-text';

describe('BoxText', () => {
  it('reads pieces with every stretch of white space one space, none at either end', () => {
    // editing-text.md "Typing": each character keeps its look; a space between fragments.
    const text = BoxText.of([
      { text: '  Hello', look: 1 },
      { text: ' ', look: 1 },
      { text: '\tworld ', look: 2 },
      { text: ' ', look: 2 },
    ]);
    expect(text).toEqual([
      { text: 'Hello ', look: 1 },
      { text: 'world', look: 2 },
    ]);
    expect(BoxText.plain(text)).toBe('Hello world');
  });

  it('takes the look of the character before the caret, or after it at the start', () => {
    const text = BoxText.of([
      { text: 'ab', look: 1 },
      { text: 'cd', look: 2 },
    ]);
    expect(BoxText.lookAt(text, 0)).toBe(1);
    expect(BoxText.lookAt(text, 2)).toBe(1);
    expect(BoxText.lookAt(text, 3)).toBe(2);
    expect(BoxText.lookAt([], 0)).toBeNull();
  });

  it('replaces a selection across runs in the look at its start', () => {
    const text = BoxText.of([
      { text: 'ab', look: 1 },
      { text: 'cd', look: 2 },
    ]);
    expect(BoxText.replace(text, 1, 3, 'XY', 9)).toEqual([
      { text: 'aXY', look: 1 },
      { text: 'd', look: 2 },
    ]);
    expect(BoxText.replace(text, 4, 4, '!', 9)).toEqual([
      { text: 'ab', look: 1 },
      { text: 'cd!', look: 2 },
    ]);
  });

  it('deletes without typing and types into an empty box in its first look', () => {
    const text = BoxText.of([{ text: 'ab', look: 1 }]);
    const emptied = BoxText.replace(text, 0, 2, '', 1);
    expect(emptied).toEqual([]);
    expect(BoxText.replace(emptied, 0, 0, 'z', 1)).toEqual([{ text: 'z', look: 1 }]);
  });

  it('lists each character’s look', () => {
    expect(
      BoxText.looks([
        { text: 'ab', look: 1 },
        { text: 'c', look: 2 },
      ]),
    ).toEqual([1, 1, 2]);
  });
});
