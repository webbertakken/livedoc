// redaction-and-protection.md "Finding text to redact": words, a list (one a line), or patterns; overlapping matches
// one; a search that asks for nothing.
import { describe, expect, it } from 'vitest';
import { RedactionFind } from './redaction-find';

const TEXT = 'Ada Lovelace met Charles Babbage. ada@example.com, Lovelace again.';
const found = (search: Parameters<typeof RedactionFind.spans>[1]): string[] =>
  RedactionFind.spans(TEXT, search).map(([start, end]) => TEXT.slice(start, end));

describe('RedactionFind', () => {
  it('finds a word or phrase as Find does', () => {
    expect(found({ by: 'words', words: 'lovelace', options: {} })).toEqual([
      'Lovelace',
      'Lovelace',
    ]);
    expect(found({ by: 'words', words: 'lovelace', options: { matchCase: true } })).toEqual([]);
    expect(found({ by: 'words', words: 'Ada', options: { wholeWords: true } })).toEqual([
      'Ada',
      'ada',
    ]);
  });

  it('finds each line of a list, passing over empty lines, overlapping matches one', () => {
    expect(found({ by: 'list', list: 'Babbage\n\n   \nAda Love\nLovelace', options: {} })).toEqual([
      'Ada Lovelace',
      'Babbage',
      'Lovelace',
    ]);
  });

  it('finds patterns', () => {
    expect(found({ by: 'patterns', patterns: ['email'] })).toEqual(['ada@example.com']);
  });

  it('says when a search asks for nothing', () => {
    expect(RedactionFind.isEmpty({ by: 'words', words: '  ', options: {} })).toBe(true);
    expect(RedactionFind.isEmpty({ by: 'list', list: '\n \n', options: {} })).toBe(true);
    expect(RedactionFind.isEmpty({ by: 'patterns', patterns: [] })).toBe(true);
    expect(RedactionFind.isEmpty({ by: 'patterns', patterns: ['date'] })).toBe(false);
  });
});
