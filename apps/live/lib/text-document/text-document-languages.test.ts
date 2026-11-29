import { describe, expect, it } from 'vitest';
import {
  TEXT_DOCUMENT_LANGUAGES,
  languageChoices,
  languageName,
  matchLanguages,
} from './text-document-languages';

// docs/specs/034-text-documents/tools.md "Language".
describe('the language list', () => {
  it('holds ISO 639-1’s languages, once each', () => {
    expect(TEXT_DOCUMENT_LANGUAGES).toHaveLength(183);
    expect(new Set(TEXT_DOCUMENT_LANGUAGES).size).toBe(183);
  });

  it('names each in the browser’s language, sorted by name, leaving out what it cannot name', () => {
    const choices = languageChoices('en');
    expect(choices.find((c) => c.tag === 'nl')?.name).toBe('Dutch');
    const names = choices.map((c) => c.name);
    expect(names).toEqual(names.toSorted((a, b) => new Intl.Collator('en').compare(a, b)));
    expect(choices.every((c) => c.name !== c.tag)).toBe(true);
    expect(languageChoices('nl').find((c) => c.tag === 'nl')?.name).toBe('Nederlands');
  });

  it('names a document’s language, or gives its tag back', () => {
    expect(languageName('fr', 'en')).toBe('French');
    expect(languageName('nl-NL', 'en')).toBe('Dutch (Netherlands)');
    expect(languageName('not a tag!', 'en')).toBe('not a tag!');
  });

  it('finds by name, accents aside, or by tag, and everything for no query', () => {
    const choices = languageChoices('en');
    expect(matchLanguages(choices, 'volapuk').map((c) => c.tag)).toEqual(['vo']);
    expect(matchLanguages(choices, 'NL').map((c) => c.tag)).toContain('nl');
    expect(matchLanguages(choices, '  ')).toBe(choices);
  });
});
