// Names that repeat what a redaction took (docs/specs/035-pdf-documents/redaction-and-protection.md "Names that repeat
// the words"): a bookmark, a place or a layer says a heading again in its own way, in other capitals, with other
// spaces, without its number. So both are compared by their letters and digits alone, either within the other. Pure.
import { PDF_REDACTION_NAME_INSIDE_MIN_CHARS, PDF_REDACTION_PHRASE_MIN_CHARS } from './limits';

/** A text by its letters and digits, each with where it stood in the text. */
type Folded = {
  readonly text: string;
  readonly from: readonly number[];
  readonly to: readonly number[];
  /** Whether a word starts, and whether one ends, at each letter. */
  readonly starts: readonly boolean[];
  readonly ends: readonly boolean[];
};

const LETTER = /[\p{L}\p{N}]/u;
/** What stands within a word unseen: soft hyphens, joiners, marks of direction. */
const UNSEEN = /[\u00ad\u200b-\u200f\u2060\ufeff\p{M}]/u;
/** A heading's number before its words: "3.", "2.1.4", "IV.", "b)", "§ 12". */
const NUMBER =
  /^[\s§#([]*(?:(?:\d+(?:[.-]\d+)*[.):\]]*|[ivxlcdm]+[.):\]]|\p{L}[.):\]])[\s\u00a0]*)+/iu;

const hasLetter = (text: string): boolean => /\p{L}/u.test(text);
const hasAny = (text: string): boolean => LETTER.test(text);

function folded(text: string): Folded {
  let letters = '';
  const from: number[] = [];
  const to: number[] = [];
  const starts: boolean[] = [];
  const ends: boolean[] = [];
  let at = 0;
  let isWord = false;
  for (const char of text) {
    const next = at + char.length;
    if (LETTER.test(char)) {
      const plain = [...char.normalize('NFKD').toLowerCase()].filter((each) => LETTER.test(each));
      plain.forEach((each, index) => {
        letters += each;
        from.push(...Array.from(each, () => at));
        to.push(...Array.from(each, () => next));
        starts.push(...Array.from(each, () => !isWord && index === 0));
        ends.push(...Array.from(each, () => false));
      });
      isWord = true;
    } else if (UNSEEN.test(char)) {
      // It goes with the letter it stands on.
      if (to.length > 0) to[to.length - 1] = next;
    } else {
      if (ends.length > 0) ends[ends.length - 1] = true;
      isWord = false;
    }
    at = next;
  }
  if (ends.length > 0) ends[ends.length - 1] = true;
  return { text: letters, from, to, starts, ends };
}

/** A text without the number a heading starts with, where words follow it. */
const unnumbered = (text: string): string => {
  const left = text.replace(NUMBER, '');
  return hasLetter(left) ? left : text;
};

/** One phrase taken by a redaction, as names are compared with it. */
type Phrase = { readonly said: string; readonly folded: Folded };

export type RedactedPhrases = readonly Phrase[];

/** Where `inner` stands in `outer` as whole words, or within one where it is long enough to be no chance. */
function* placesOf(inner: string, outer: Folded, insideFrom: number): Generator<number> {
  if (inner === '') return;
  for (let at = outer.text.indexOf(inner); at >= 0; at = outer.text.indexOf(inner, at + 1)) {
    const isWhole = outer.starts[at]! && outer.ends[at + inner.length - 1]!;
    if (isWhole || inner.length >= insideFrom) yield at;
  }
}

export const RedactedNames = {
  /** The phrases taken, longest first, so one within another never leaves the rest of it behind. */
  phrases: (taken: Iterable<string>): RedactedPhrases => {
    const all = new Map<string, Phrase>();
    for (const said of taken) {
      const one = { said, folded: folded(unnumbered(said)) };
      if (one.folded.text.length >= PDF_REDACTION_PHRASE_MIN_CHARS) all.set(said, one);
    }
    return [...all.values()].toSorted((a, b) => b.said.length - a.said.length);
  },

  /** `text` with every phrase in it taken out; the same text where it says none. */
  without: (text: string, phrases: RedactedPhrases): string => {
    let left = text;
    for (const { said, folded: phrase } of phrases) {
      left = left.split(said).join('');
      for (;;) {
        const name = folded(left);
        const [at] = placesOf(phrase.text, name, PDF_REDACTION_NAME_INSIDE_MIN_CHARS);
        if (at === undefined) break;
        left = left.slice(0, name.from[at]) + left.slice(name.to[at + phrase.text.length - 1]);
      }
    }
    return left;
  },

  /** Whether all a name says was said in what a redaction took, word for word. */
  isRepeated: (
    name: string,
    phrases: RedactedPhrases,
    least = PDF_REDACTION_PHRASE_MIN_CHARS,
  ): boolean => {
    const words = folded(unnumbered(name)).text;
    if (words.length < least) return false;
    return phrases.some(({ folded: phrase }) => {
      const [at] = placesOf(words, phrase, Infinity);
      return at !== undefined;
    });
  },

  /** Whether a name shares a word with what a redaction took, one long enough to say something. */
  sharesWord: (name: string, phrases: RedactedPhrases): boolean =>
    (name.match(/[\p{L}\p{N}\p{M}\u00ad]+/gu) ?? []).some((word) =>
      RedactedNames.isRepeated(word, phrases),
    ),

  /** Whether anything is left to read of a name: a letter, or, where it never had one, a digit. */
  saysNothing: (left: string, before: string): boolean =>
    hasLetter(before) ? !hasLetter(left) : !hasAny(left),
} as const;
