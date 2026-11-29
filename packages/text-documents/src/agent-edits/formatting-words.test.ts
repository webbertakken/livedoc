import { describe, expect, it } from 'vitest';
import { markWords, propertyWords, valueWords } from './formatting-words';

// docs/specs/027-repositories/native-files.md "A text document", both moved: a formatting clash noted with each
// property and the file's value.

describe('formatting words', () => {
  it.each([
    [undefined, 'none'],
    [null, 'none'],
    [true, 'on'],
    [false, 'off'],
    [12, '12'],
    ['center', 'center'],
    [{ value: '#ff0000' }, '#ff0000'],
    [{ href: 'https://a.example' }, 'https://a.example'],
    [{ rule: 'exact', pt: 14 }, '{"rule":"exact","pt":14}'],
  ])('says %j as %s', (value, words) => {
    expect(valueWords(value)).toBe(words);
  });

  it('names a paragraph property', () => {
    expect(propertyWords('style', 'Heading 2')).toBe('style "Heading 2"');
    expect(propertyWords('style', undefined)).toBe('style none');
    expect(propertyWords('list', { level: 1, draws: { kind: 'number' } })).toBe(
      'list number level 2',
    );
    expect(propertyWords('list', { level: 0, draws: null })).toBe('list level 1');
    expect(propertyWords('list', undefined)).toBe('list none');
    expect(propertyWords('props.align', 'center')).toBe('align center');
    expect(propertyWords('text.bold', true)).toBe('paragraph mark bold on');
  });

  it('names a character mark at its stretch', () => {
    expect(markWords('bold', { value: true }, 'Hi')).toBe('bold on at "Hi"');
    expect(markWords('text_style', 'Emphasis', 'Hi')).toBe('character style "Emphasis" at "Hi"');
    expect(markWords('link', undefined, 'Hi')).toBe('link none at "Hi"');
  });
});
