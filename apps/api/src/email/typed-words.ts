// docs/specs/014-identity/transactional-email.md "Words a person typed": a team's, a document's or a person's name and
// a quoted comment reach an email as words, never as an address to follow. Mail programs make a link of anything that
// looks like one, so a space goes in where an address would hold together: after the dots of a domain and before the
// slashes of a scheme. Every template puts typed words through `typedHtml` or `typedText`.

import { xmlEscape } from '@livedoc/icons';

// Characters nobody sees, which would hide an address from the patterns below or turn its letters round: soft hyphen,
// zero-width space, word joiners, direction marks, byte order mark.
const UNSEEN = /[\u00ad\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g;

// A dot with something before it and a letter or digit after it, in every form a browser reads as a dot; joiners
// between them do not count. A dot between two digits (3.5, 10.30) starts no domain and stays.
const DOMAIN_DOT =
  /(?<=[^\s.。．｡․])(?<!\p{N}(?=.\p{N}))([.。．｡․])[\u200c\u200d]*(?=[\p{L}\p{N}])/gu;
const SCHEME = /:(?=[\\/]{2})/g;

export function withoutAddresses(words: string): string {
  return words.replace(UNSEEN, '').replace(DOMAIN_DOT, '$1 ').replace(SCHEME, ': ');
}

export function holdsAddress(words: string): boolean {
  return withoutAddresses(words) !== words.replace(UNSEEN, '');
}

/** Typed words for an email's HTML. */
export const typedHtml = (words: string): string => xmlEscape(withoutAddresses(words));

/** Typed words for a subject: one line, cut short. */
export const typedText = (words: string): string => oneLine(withoutAddresses(words));

export const SUBJECT_WORDS_MAX = 80;

export function oneLine(words: string): string {
  return words.replace(/[\r\n]+/g, ' ').slice(0, SUBJECT_WORDS_MAX);
}
