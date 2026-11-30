import { describe, expect, it } from 'vitest';
import { documentSpellingTag, spellingLanguageFor, SPELLING_LANGUAGES } from './spelling-languages';

describe('spellingLanguageFor', () => {
  it('ships English (US and UK), Dutch and French', () => {
    expect(SPELLING_LANGUAGES).toEqual(['en-US', 'en-GB', 'nl', 'fr']);
  });

  it.each([
    ['en', 'en-US'],
    ['en-US', 'en-US'],
    ['en-CA', 'en-US'],
    ['en_us', 'en-US'],
    ['en-GB', 'en-GB'],
    ['en-gb', 'en-GB'],
    ['en-IE', 'en-GB'],
    ['en-AU', 'en-GB'],
    ['en-NZ', 'en-GB'],
    ['en-ZA', 'en-GB'],
    ['en-IN', 'en-GB'],
    ['en-Latn-GB', 'en-GB'],
    ['nl', 'nl'],
    ['nl-BE', 'nl'],
    ['fr', 'fr'],
    ['fr-CA', 'fr'],
  ])('reads %s as %s', (tag, language) => {
    expect(spellingLanguageFor(tag)).toBe(language);
  });

  it.each(['de', 'de-DE', 'es', 'eng', '', null, undefined])('ships none for %s', (tag) => {
    expect(spellingLanguageFor(tag)).toBeNull();
  });
});

describe('documentSpellingTag', () => {
  it('is the document’s own language, else the browser’s', () => {
    expect(documentSpellingTag('nl-NL')).toBe('nl-NL');
    expect(documentSpellingTag()).toBe(navigator.language);
    expect(documentSpellingTag(null)).toBe(navigator.language);
    expect(documentSpellingTag('  ')).toBe(navigator.language);
  });
});
