// The pages Select pages takes (docs/specs/035-pdf-documents/organising-pages.md "The organise view"): numbers and
// runs ("1-3"), `odd`, `even`, `landscape` and `portrait` (a page as shown, square counted portrait), joined by commas,
// in any order and any case; and what a range that is none says ("Errors"). Pure.

const RUN = /^(\d+)(?:\s*[-\u2013]\s*(\d+))?$/u;

type Shape = { readonly width: number; readonly height: number };

/** Which pages a word names, by index and shape. */
const WORDS: Readonly<Record<string, (index: number, page: Shape) => boolean>> = {
  odd: (index) => index % 2 === 0,
  even: (index) => index % 2 === 1,
  landscape: (_, page) => page.width > page.height,
  portrait: (_, page) => page.width <= page.height,
};

export type PageChoice =
  | { readonly ok: true; readonly indexes: readonly number[] }
  | { readonly ok: false; readonly reason: 'not-a-range' | 'no-page'; readonly words: string };

/** What the field says of a range that is none `(default)` ("Errors"). */
export const PageChoiceCopy = {
  notARange: 'Pages like 1-3, 8, odd, even or landscape.',
  noPage: (from: number, to: number, count: number) =>
    `${from === to ? `There is no page ${from}` : `There are no pages ${from}-${to}`}. This PDF has ${count} ${
      count === 1 ? 'page' : 'pages'
    }.`,
} as const;

const notARange: PageChoice = { ok: false, reason: 'not-a-range', words: PageChoiceCopy.notARange };

/** The pages `text` names among `pages`, by index from 0, ascending and each once. */
export function parsePageChoice(text: string, pages: readonly Shape[]): PageChoice {
  const parts = text
    .split(',')
    .map((part) => part.trim().toLowerCase())
    .filter((part) => part !== '');
  if (parts.length === 0) return notARange;
  const chosen = new Set<number>();
  for (const part of parts) {
    const word = WORDS[part];
    if (word) {
      pages.forEach((page, index) => {
        if (word(index, page)) chosen.add(index);
      });
      continue;
    }
    const found = RUN.exec(part);
    if (!found) return notARange;
    const from = Number(found[1]);
    const to = found[2] === undefined ? from : Number(found[2]);
    if (to < from) return notARange;
    if (from < 1 || to > pages.length)
      return { ok: false, reason: 'no-page', words: PageChoiceCopy.noPage(from, to, pages.length) };
    for (let page = from; page <= to; page += 1) chosen.add(page - 1);
  }
  return { ok: true, indexes: [...chosen].sort((a, b) => a - b) };
}
