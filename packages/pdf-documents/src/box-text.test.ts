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

  it('puts characters in the look and the format of a run given', () => {
    // editing-text.md "Lists": a marker in the look of the text it stands before.
    const text: BoxText = [
      { text: 'ab', look: 1 },
      { text: 'cd', look: 2, format: { bold: true } },
    ];
    expect(BoxText.put(text, 2, 3, 'X', text[0]!)).toEqual([
      { text: 'abX', look: 1 },
      { text: 'd', look: 2, format: { bold: true } },
    ]);
  });

  it('swaps characters for words in the look of the first swapped, and swaps nothing in no words', () => {
    // editing-text.md "Find and replace": a replacement takes the look of the first character it replaces.
    const text = BoxText.of([
      { text: 'ab', look: 1 },
      { text: 'cd', look: 2 },
    ]);
    expect(BoxText.swap(text, 2, 3, 'X')).toEqual([
      { text: 'ab', look: 1 },
      { text: 'Xd', look: 2 },
    ]);
    expect(BoxText.swap([], 0, 0, 'X')).toEqual([]);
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

// editing-text.md "Formatting": a format changes the characters it is given; typed text takes the format at the caret.
describe('BoxText formats', () => {
  const text: BoxText = [
    { text: 'Hello ', look: 3 },
    { text: 'there', look: 5 },
  ];

  it('formats the characters between two indexes, splitting runs where it starts and ends', () => {
    expect(BoxText.format(text, 2, 8, { underline: true })).toEqual([
      { text: 'He', look: 3 },
      { text: 'llo ', look: 3, format: { underline: true } },
      { text: 'th', look: 5, format: { underline: true } },
      { text: 'ere', look: 5 },
    ]);
  });

  it('joins runs again when a format is taken away', () => {
    const underlined = BoxText.format(text, 2, 8, { underline: true });
    expect(BoxText.format(underlined, 0, 11, { underline: null })).toEqual(text);
  });

  it('patches each run by its own look, where a format depends on it', () => {
    const bolded = BoxText.format(text, 0, 11, (run) => ({ bold: run.look === 3 ? null : true }));
    expect(bolded).toEqual([
      { text: 'Hello ', look: 3 },
      { text: 'there', look: 5, format: { bold: true } },
    ]);
  });

  it('types in the format at the caret', () => {
    const sized = BoxText.format(text, 0, 6, { size: 20 });
    expect(BoxText.replace(sized, 6, 6, '!', 3)).toEqual([
      { text: 'Hello !', look: 3, format: { size: 20 } },
      { text: 'there', look: 5 },
    ]);
  });

  it('reads the runs between two indexes, and each character’s format', () => {
    const sized = BoxText.format(text, 0, 2, { size: 20 });
    expect(BoxText.between(sized, 1, 4)).toEqual([
      { text: 'e', look: 3, format: { size: 20 } },
      { text: 'll', look: 3 },
    ]);
    expect(BoxText.formats(sized).slice(0, 3)).toEqual([{ size: 20 }, { size: 20 }, undefined]);
  });
});
