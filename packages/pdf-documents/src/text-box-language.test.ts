import { describe, expect, it } from 'vitest';
import type { TagElement } from './page-tags';
import { TextBoxLanguage } from './text-box-language';
import type { TextBox } from './text-boxes';

// editing-text.md "Typing": Spelling, in the language the file gives for the text, or the person's.
const element = (lang: string, kids: TagElement['kids']): TagElement => ({
  type: 'P',
  alt: '',
  actual: '',
  lang,
  kids,
});
const box = (fragments: number[]) => ({ fragments }) as unknown as TextBox;

describe('TextBoxLanguage', () => {
  it('takes a language tag shaped as BCP 47, and nothing else', () => {
    expect(TextBoxLanguage.tag(' en-GB ')).toBe('en-GB');
    expect(TextBoxLanguage.tag('zh-Hant-TW')).toBe('zh-Hant-TW');
    for (const value of ['', 'e', 'en_GB', 'en GB', '"><x', null, undefined])
      expect(TextBoxLanguage.tag(value)).toBeUndefined();
  });

  it('gives marked content its element’s language, or its nearest ancestor’s', () => {
    const tree = [element('fr', [1, element('', [2]), element('de', [3])]), element('', [4])];
    expect(TextBoxLanguage.marked(tree)).toEqual(
      new Map([
        [1, 'fr'],
        [2, 'fr'],
        [3, 'de'],
      ]),
    );
  });

  it('gives a box its first fragment’s language, else the file’s, else none', () => {
    const mcids = new Map([
      [10, 1],
      [20, 4],
    ]);
    const given = TextBoxLanguage.given(
      [box([10, 20]), box([20]), box([])],
      (at) => mcids.get(at),
      new Map([[1, 'fr']]),
      'en',
    );
    expect(given.map((each) => each.lang)).toEqual(['fr', 'en', 'en']);
    expect(TextBoxLanguage.given([box([20])], () => 4, new Map(), undefined)[0]).not.toHaveProperty(
      'lang',
    );
  });
});
