// The rows of Remove hidden information drawn on pages (docs/specs/035-pdf-documents/redaction-and-protection.md "What
// each row reads and removes"): what is in a layer off, hidden text, recognised text, content cropped off or not to be
// seen, and text something lies over. Every text and picture is judged where it shows, down through the forms a page
// draws (page-leaves.ts), by the judge of that page (page-judge.ts); what one content draws is hidden where
// it is hidden at every place that content is drawn. What patterns and masks draw is judged on pages of its own
// (laid-contents.ts). What is ticked is then taken out by the operators that draw it.
import type { PDF, PdfDict } from '@libpdf/core';
import type { PageMatrix } from '../engine-contract';
import { withoutDrawn, type Taken } from './drawn-operations';
import { glyphsShownBy, movedBetween } from './glyph-places';
import { shownBox } from './page-boxes-read';
import { PageJudge, type PageHiddenKind, type Verdict } from './page-judge';
import { leavesOf, type Content, type Contents } from './page-leaves';
import type { ReaderFile } from './reader-file';

/** What an object of a content is hidden as, at every place it is drawn, and those places. */
export type HiddenObject = Verdict & { readonly pages: readonly number[] };

/** What a content draws hidden, by its objects' places in it, and what taking them out of it goes by. */
export type HiddenIn = {
  readonly content: Content;
  readonly objects: ReadonlyMap<number, HiddenObject>;
  /** Each text's own matrix, from its space to its content's. */
  readonly matrices: ReadonlyMap<number, PageMatrix>;
};

/** What the pages hide, a content at a time, and the pages that were not read to the end. */
export type PagesJudged = {
  readonly contents: readonly HiddenIn[];
  readonly unread: readonly number[];
  /** The words taken by a row that hides them, as they read. */
  readonly words: readonly string[];
};

/** A page to judge: the page whose content it is, and what it stands on. */
export type JudgedPage = {
  readonly holder: PdfDict;
  /** Where a finding on it is said to be: a page of the file; null for none. */
  readonly page: number | null;
  /** Whether what it draws stands on paper: not so for a pattern or a mask, whose surroundings are not known. */
  readonly paper: boolean;
};

/** What stays hidden of an object at two places it is drawn: what both hide. */
function together(one: Verdict | null, other: Verdict | null): Verdict | null {
  if (!one || !other) return null;
  // Something that only lies over a text hides none of it.
  if (one.kind === 'overlapping' || other.kind === 'overlapping')
    return { kind: 'overlapping', taken: 'whole' };
  if (one.taken === 'whole') return { kind: one.kind, taken: other.taken };
  const both = new Set(
    [...one.taken].filter((at) => other.taken === 'whole' || other.taken.has(at)),
  );
  return both.size > 0 ? { kind: one.kind, taken: both } : null;
}

/** What the pages of a file hide, `pages` in the reader's order, each content judged by every place it is drawn. */
export function judgePages(
  file: ReaderFile,
  pdf: PDF,
  contents: Contents,
  pages: readonly JudgedPage[],
  onPage: () => void = () => {},
): PagesJudged {
  type Held = {
    content: Content;
    verdicts: Map<number, { verdict: Verdict | null; pages: Set<number>; words: string }>;
    matrices: Map<number, PageMatrix>;
  };
  const held = new Map<PdfDict, Held>();
  const unread = new Set<number>();
  pages.forEach(({ holder, page: place, paper }, index) => {
    const isRead = file.withPage(index, (page) => {
      const shown = shownBox(file, page);
      if (!shown || !(shown[2] > shown[0] && shown[3] > shown[1])) return true;
      const leaves = leavesOf(file, page, contents, holder);
      if (!leaves) return false;
      const judge = new PageJudge(file, page, pdf, { leaves, shown, paper });
      try {
        const verdicts = judge.verdicts();
        if (!verdicts) return false;
        for (const [leaf, verdict] of verdicts) {
          const { content, at } = leaf;
          const own: Held = held.get(content.holder) ?? {
            ...{ content, verdicts: new Map(), matrices: new Map() },
          };
          held.set(content.holder, own);
          const before = own.verdicts.get(at);
          const joined = before ? together(before.verdict, verdict) : verdict;
          const on = before?.pages ?? new Set<number>();
          if (place !== null) on.add(place);
          const words =
            before?.words ?? (verdict && leaf.kind === 'text' ? judge.wordsOf(leaf).trim() : '');
          own.verdicts.set(at, { verdict: joined, pages: on, words });
          const matrix = leaf.kind === 'text' ? judge.matrixOf(leaf) : null;
          if (matrix) own.matrices.set(at, matrix);
        }
        return true;
      } finally {
        judge.close();
      }
    });
    if (!isRead) unread.add(place ?? 0);
    onPage();
  });
  const judged = [...held.values()].map(({ content, verdicts, matrices }): HiddenIn => ({
    ...{ content, matrices },
    objects: new Map(
      [...verdicts].flatMap(([at, { verdict, pages: on }]) =>
        verdict ? [[at, { ...verdict, pages: [...on].toSorted((a, b) => a - b) }] as const] : [],
      ),
    ),
  }));
  return {
    contents: judged.filter(({ objects }) => objects.size > 0),
    unread: [...unread].toSorted((a, b) => a - b),
    words: [...held.values()].flatMap(({ verdicts }) =>
      [...verdicts.values()].flatMap(({ verdict, words }) =>
        verdict && verdict.taken === 'whole' && verdict.kind !== 'overlapping' && words !== ''
          ? verdict.kind === 'recognisedText'
            ? []
            : [words]
          : [],
      ),
    ),
  };
}

/**
 * A content without what the rows `kinds` hide in it, or only what is hidden whole; null where one could not be taken
 * by itself.
 */
export function withoutHidden(
  pdf: PDF,
  { content, objects, matrices }: HiddenIn,
  kinds: ReadonlySet<PageHiddenKind>,
  wholeOnly = false,
): Uint8Array | null {
  const taken = new Map<number, Taken>();
  for (const [at, { kind, taken: how }] of objects)
    if (kind !== 'overlapping' && kinds.has(kind) && !(wholeOnly && how !== 'whole'))
      taken.set(at, how);
  if (taken.size === 0) return content.bytes;
  return withoutDrawn(content.bytes, content.drawn, taken, {
    glyphs: (at) => glyphsShownBy(pdf, content, at),
    between: (from, at) => {
      const [one, other] = [matrices.get(from), matrices.get(at)];
      return one && other ? movedBetween(one, other, content.drawn[at]!.setting!.size) : null;
    },
  });
}
