// What the structure tree and other words for screen readers say again of what is hidden
// (docs/specs/035-pdf-documents/redaction-and-protection.md "What each row reads and removes"): they stay, for a file
// is read aloud by them, so each that repeats hidden words is named for a person to look at.
import { PdfDict, PdfString, type PDF, type PdfObject } from '@libpdf/core';
import { RedactedNames } from '../redaction-names';
import { resolved } from './page-content';

/** Entries read aloud, or in place of what a page shows. */
const READ_ALOUD = ['Alt', 'ActualText', 'E'] as const;
/** A structure element's title; what a link says of itself. */
const TITLE = 'T';
const LINK_WORDS = 'Contents';

/** How many of the texts for screen readers among `seen` say one of `words` again. */
export function repeatedAloud(
  pdf: PDF,
  seen: ReadonlySet<PdfObject>,
  words: readonly string[],
): number {
  const phrases = RedactedNames.phrases(words);
  if (phrases.length === 0) return 0;
  const repeats = (dict: PdfDict, key: string): boolean => {
    const held = resolved(pdf, dict.get(key));
    if (!(held instanceof PdfString)) return false;
    const text = held.asString();
    return RedactedNames.without(text, phrases) !== text || RedactedNames.isRepeated(text, phrases);
  };
  let count = 0;
  for (const dict of seen) {
    if (!(dict instanceof PdfDict)) continue;
    const isElement = dict.has('S') && dict.has('P') && !dict.has('Subtype');
    const isLink = dict.getName('Subtype')?.value === 'Link';
    const keys = [...READ_ALOUD, ...(isElement ? [TITLE] : []), ...(isLink ? [LINK_WORDS] : [])];
    count += keys.filter((key) => repeats(dict, key)).length;
  }
  return count;
}
