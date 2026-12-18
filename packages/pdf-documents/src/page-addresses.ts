// The addresses written on a page (docs/specs/035-pdf-documents/objects.md "Links": Create links from addresses): runs
// of its text that read as a web address or an email address, each as a reader opens it, with the lines it is drawn
// on; and which of them no link covers yet. Pure: it reads a `PageText`, never the file.
import type { Quad } from './mark';
import { LinkTarget } from './link-target';
import type { ObjectBounds } from './object-place';
import type { PageText } from './page-text';
import { TextRange, type TextSpan } from './text-range';

/** An address found on a page: as written, as a reader opens it, where it is in the text, and a quad a line. */
export type FoundAddress = {
  readonly written: string;
  readonly address: string;
  readonly span: TextSpan;
  readonly quads: readonly Quad[];
};

// A web address: `http://`, `https://` or `www.` not inside a word, up to a space or a line break.
const WEB = /(?<![\p{L}\p{N}@/])(?:https?:\/\/|www\.)\S+/giu;
// The reader's mark of a word broken by a hyphen at a line's end: an address ends there too.
const BROKEN_WORD = '\u0002';
// An email address: a name, `@`, and a domain of two parts or more, not inside a word or an address.
const EMAIL = /(?<![\p{L}\p{N}._%+\-/:])[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu;
// Punctuation that ends a sentence, not an address.
const TRAILING = new Set(['.', ',', ';', ':', '!', '?', "'", '"']);
const BRACKETS: Readonly<Record<string, string>> = { ')': '(', ']': '[', '}': '{' };

const count = (text: string, character: string): number => text.split(character).length - 1;

/** The run as an address ends: trailing punctuation off, and a closing bracket the run never opened. */
function trimmed(run: string): string {
  let text = run;
  for (;;) {
    const last = text.at(-1) ?? '';
    const opener = BRACKETS[last];
    if (TRAILING.has(last) || (opener && count(text, last) > count(text, opener)))
      text = text.slice(0, -1);
    else return text;
  }
}

/** The address a reader opens for what is written; null where it is none, or names no domain of two parts. */
function openedOf(written: string, email: boolean): string | null {
  const href = email
    ? `mailto:${written}`
    : /^www\./i.test(written)
      ? `https://${written}`
      : written;
  const target = LinkTarget.ofAddress(href);
  if (target.kind !== 'address') return null;
  if (email) return target.address;
  // A domain of two parts or more, past a leading `www.`.
  const host = new URL(target.address).hostname.replace(/^www\./i, '');
  return host.includes('.') ? target.address : null;
}

export const PageAddresses = {
  /** The addresses on the page in reading order; one inside another is found once, as the longer. */
  find: (page: PageText): FoundAddress[] => {
    const runs: { start: number; written: string; email: boolean }[] = [];
    for (const match of page.text.matchAll(WEB))
      runs.push({
        start: match.index,
        written: trimmed(match[0].split(BROKEN_WORD)[0]!),
        email: false,
      });
    for (const match of page.text.matchAll(EMAIL)) {
      const inside = runs.some(
        (run) =>
          !run.email && match.index < run.start + run.written.length && run.start < match.index,
      );
      if (!inside) runs.push({ start: match.index, written: match[0], email: true });
    }
    runs.sort((one, other) => one.start - other.start);
    return runs.flatMap(({ start, written, email }) => {
      const address = openedOf(written, email);
      if (!address) return [];
      const span: TextSpan = [start, start + written.length];
      return [{ written, address, span, quads: TextRange.quads(page, [span]) }];
    });
  },

  /** Those whose middle lies inside none of `links`, each a link's rectangle on the page. */
  unlinked: (found: readonly FoundAddress[], links: readonly ObjectBounds[]): FoundAddress[] =>
    found.filter(({ quads }) => {
      const [first] = quads;
      if (!first) return true;
      const x = (first[0] + first[2]) / 2;
      const y = (first[1] + first[5]) / 2;
      return !links.some(
        ([left, bottom, right, top]) => x >= left && x <= right && y >= bottom && y <= top,
      );
    }),
} as const;
