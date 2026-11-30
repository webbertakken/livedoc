// The languages LiveDoc checks spelling in itself (docs/specs/034-text-documents/tools.md "Spelling and grammar"):
// each has a Hunspell dictionary with a licence the repo allows; any other language keeps the browser's own check.
export const SPELLING_LANGUAGES = ['en-US', 'en-GB', 'nl', 'fr'] as const;
export type SpellingLanguage = (typeof SPELLING_LANGUAGES)[number];

// The regions whose English is spelled the British way; any other English is checked as English (US).
const BRITISH_ENGLISH_REGIONS: ReadonlySet<string> = new Set(['gb', 'ie', 'au', 'nz', 'za', 'in']);

/** The shipped dictionary for a BCP 47 language tag, or null where the browser's own check stays on. */
export function spellingLanguageFor(tag: string | null | undefined): SpellingLanguage | null {
  const [language = '', ...rest] = (tag ?? '').toLowerCase().split(/[-_]/);
  // The region is the first subtag of two letters or three digits after the language (a script, such as Latn, before
  // it is skipped).
  const region = rest.find((subtag) => /^([a-z]{2}|\d{3})$/.test(subtag)) ?? '';
  if (language === 'en') return BRITISH_ENGLISH_REGIONS.has(region) ? 'en-GB' : 'en-US';
  if (language === 'nl') return 'nl';
  if (language === 'fr') return 'fr';
  return null;
}

/** The language a document is checked in: its own (File > Language), else the browser's. */
export const documentSpellingTag = (own?: string | null): string =>
  own?.trim() || (typeof navigator === 'undefined' ? '' : (navigator.language ?? ''));
