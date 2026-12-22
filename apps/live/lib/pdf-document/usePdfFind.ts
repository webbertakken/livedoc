'use client';

// Find on a PDF document's surface (docs/specs/035-pdf-documents/reading-surface.md "Find"): the field's query and
// options, a search once the query rests, stopped by a newer one, its results told page by page, the current one, and
// going to it, a jump Previous view comes back from. One person's, never stored. Find and replace
// (editing-text.md "Find and replace") opens it with its Replace row, which searches the text boxes' words as they
// stand: a change to them searches again quietly, keeping the current match, and a Replace makes the match after the
// one it replaced current.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  PDF_FIND_SETTLE_MS,
  type LinkTarget,
  type PageInfo,
  type PageTurns,
  type PdfEngine,
  type Quad,
  type TextSpan,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import {
  searchPdf,
  type PdfFindOptions,
  type PdfFindProgress,
  type PdfFindResult,
} from './pdf-find';
import { jumpToMatch } from './pdf-match-jump';
import { FIND, FIND_AND_REPLACE } from './pdf-menus';
import { searchPdfBoxes, type PdfReplaceSource } from './pdf-replace';
import { textEditKey } from './pdf-text-edit-changes';
import { FIND_NEXT, FIND_PREVIOUS } from './pdf-shortcuts';
import type { PdfSpot } from './usePdfView';

export const PDF_FIND_OPTIONS_OFF: PdfFindOptions = {
  matchCase: false,
  wholeWords: false,
  marks: false,
  bookmarks: false,
};

/**
 * The tints of one page: every result on it, and the current one; and, for the accessible tree, the matches in the
 * page's text as spans of it (accessibility.md "The accessible tree").
 */
export type PdfFindTints = {
  readonly found: readonly Quad[];
  readonly current: readonly Quad[];
  readonly spans: { readonly found: readonly TextSpan[]; readonly current: readonly TextSpan[] };
};

/** Where to go on after a Replace: past what the replacement put, in the box it was put in. */
export type PdfFindResume = {
  /** The replaced match's place in the list. */
  readonly at: number;
  /** Its box, by `textEditKey`. */
  readonly key: string;
  /** The character after the replacement in that box. */
  readonly from: number;
};

/**
 * The match a Replace goes on to: the first at or after the one replaced that the replacement did not make; round to
 * the first once every page is searched; null until the search reaches it, or with no match left.
 */
export function resumedAt(
  progress: PdfFindProgress,
  pages: number,
  { at, key, from }: PdfFindResume,
): number | null {
  const { results } = progress;
  let next = at;
  for (; next < results.length; next += 1) {
    const result = results[next]!;
    const inside =
      result.kind === 'box' &&
      textEditKey(result.page, result.box) === key &&
      result.span[0] < from;
    if (!inside) return next;
  }
  return progress.searched === pages && results.length > 0 ? 0 : null;
}

/** What the count says (reading-surface.md "Find"). */
export function pdfFindCount(
  progress: PdfFindProgress | null,
  current: number | null,
  pages: number,
): string {
  if (!progress) return '';
  if (progress.searched < pages)
    return `Searching ${progress.searched.toLocaleString('en-GB')} of ${pages.toLocaleString('en-GB')} pages…`;
  if (progress.total === 0) return 'No results';
  const total =
    progress.total > progress.results.length
      ? `${progress.results.length.toLocaleString('en-GB')}+`
      : progress.total.toLocaleString('en-GB');
  return `${(current ?? 0) + 1} of ${total}`;
}

export function usePdfFind({
  engine,
  pages,
  turns,
  jump,
  follow,
  boxes = null,
}: {
  engine: Pick<PdfEngine, 'pageText' | 'fileMarks' | 'outline' | 'pageMatrix'> | null;
  pages: readonly PageInfo[];
  turns: PageTurns;
  // Goes to a place on a page, keeping where the view was (usePdfViewHistory.ts).
  jump: (index: number, at?: PdfSpot) => void;
  // Follows a bookmark found, as the outline does.
  follow: (target: LinkTarget | null) => void;
  // The text boxes' words, where this person may replace them: in Editing, with page text theirs to change.
  boxes?: PdfReplaceSource | null;
}) {
  const [open, setOpen] = useState(false);
  // Changes each time the field is asked for: focus goes to it.
  const [focusNonce, setFocusNonce] = useState(0);
  const [query, setQuery] = useState('');
  const [options, setOptions] = useState(PDF_FIND_OPTIONS_OFF);
  const [progress, setProgress] = useState<PdfFindProgress | null>(null);
  const [current, setCurrent] = useState<number | null>(null);
  const [listOpen, setListOpen] = useState(false);
  // Whether Find and replace opened the field: its Replace row shows while the boxes may be replaced.
  const [replacing, setReplacing] = useState(false);
  const replaceRow = open && replacing && boxes !== null;
  const searchedBoxes = replaceRow ? boxes : null;
  // What the last search asked: one asking the same again searches quietly, keeping the current match.
  const asked = useRef('');
  const resume = useRef<PdfFindResume | null>(null);
  // The search under way: an older one stops at its next page.
  const searching = useRef(0);

  const goTo = useCallback(
    (result: PdfFindResult) => {
      if (result.kind === 'bookmark') return follow(result.target);
      jumpToMatch({ engine, pages, turns, jump }, result.page, result.quads);
    },
    [engine, pages, turns, jump, follow],
  );

  // Read as a search tells its first result: a change of view or turn never starts the search again.
  const goToLatest = useRef(goTo);
  useLayoutEffect(() => {
    goToLatest.current = goTo;
  });

  useEffect(() => {
    const token = (searching.current += 1);
    if (!open || !engine || query.trim().length === 0) return;
    const asking = JSON.stringify([query, options, searchedBoxes !== null]);
    const quiet = asking === asked.current;
    const timer = setTimeout(() => {
      asked.current = asking;
      if (!quiet) track('Pdf', 'Searched', 'Find');
      let first = !quiet;
      const onProgress = (now: PdfFindProgress) => {
        setProgress(now);
        const done = now.searched === pages.length;
        const pending = resume.current;
        if (pending) {
          const next = resumedAt(now, pages.length, pending);
          if (next !== null || done) {
            resume.current = null;
            setCurrent(next);
            if (next !== null) goToLatest.current(now.results[next]!);
          }
        } else if (first && now.results.length > 0) {
          first = false;
          setCurrent(0);
          goToLatest.current(now.results[0]!);
        } else if (quiet && done)
          setCurrent((was) =>
            was === null || now.results.length === 0 ? null : Math.min(was, now.results.length - 1),
          );
        if (done) debugLog(`[pdf] find-searched pages=${now.searched} results=${now.total}`);
      };
      const stopped = () => searching.current !== token;
      if (searchedBoxes)
        void searchPdfBoxes(searchedBoxes, query, options, { stopped, onProgress });
      else
        void searchPdf({ ...engine, pages: pages.length }, query, options, { stopped, onProgress });
    }, PDF_FIND_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [open, engine, pages.length, query, options, searchedBoxes]);

  const listed = useMemo(() => progress?.results ?? [], [progress]);
  const step = useCallback(
    (by: 1 | -1) => {
      if (listed.length === 0) return;
      const next = current === null ? (by === 1 ? 0 : listed.length - 1) : current + by;
      const at = (next + listed.length) % listed.length;
      setCurrent(at);
      goTo(listed[at]!);
    },
    [listed, current, goTo],
  );

  const choose = useCallback(
    (at: number) => {
      const result = listed[at];
      if (!result) return;
      setCurrent(at);
      goTo(result);
    },
    [listed, goTo],
  );

  const ask = useCallback((next: string) => {
    resume.current = null;
    setQuery(next);
    setProgress(null);
    setCurrent(null);
  }, []);
  const setOption = useCallback((name: keyof PdfFindOptions, on: boolean) => {
    setOptions((before) => ({ ...before, [name]: on }));
    setProgress(null);
    setCurrent(null);
  }, []);

  const close = useCallback(() => {
    searching.current += 1;
    asked.current = '';
    resume.current = null;
    setOpen(false);
    setListOpen(false);
    setProgress(null);
    setCurrent(null);
  }, []);

  const actions = useMemo<OfficeActions>(
    () => ({
      [FIND]: {
        run: () => {
          setOpen(true);
          setReplacing(false);
          setFocusNonce((n) => n + 1);
        },
      },
      ...(boxes
        ? {
            [FIND_AND_REPLACE]: {
              run: () => {
                setOpen(true);
                setReplacing(true);
                setFocusNonce((n) => n + 1);
              },
            },
          }
        : {}),
      ...(open && listed.length > 0
        ? { [FIND_NEXT]: { run: () => step(1) }, [FIND_PREVIOUS]: { run: () => step(-1) } }
        : {}),
    }),
    [open, listed.length, step, boxes],
  );

  // Every result on a page tinted, the current one stronger (reading-surface.md "Find").
  const tints = useMemo((): ReadonlyMap<number, PdfFindTints> => {
    type Tints = {
      found: Quad[];
      current: Quad[];
      spans: { found: TextSpan[]; current: TextSpan[] };
    };
    const byPage = new Map<number, Tints>();
    listed.forEach((result, at) => {
      if (result.kind === 'bookmark') return;
      const tint = byPage.get(result.page) ?? {
        found: [],
        current: [],
        spans: { found: [], current: [] },
      };
      const which = at === current ? 'current' : 'found';
      tint[which].push(...result.quads);
      // Only a match in the pages' text lies in the tree's text: a mark's words and a box's do not.
      if (result.kind === 'text') tint.spans[which].push(result.span);
      byPage.set(result.page, tint);
    });
    return byPage;
  }, [listed, current]);

  return {
    open,
    replacing: replaceRow,
    focusNonce,
    query,
    options,
    progress,
    current,
    listOpen,
    tints,
    count: pdfFindCount(progress, current, pages.length),
    actions,
    ask,
    setOption,
    step,
    choose,
    close,
    setListOpen,
    /** After a Replace: the next search makes the match after the replaced one current. */
    resume: (at: PdfFindResume) => {
      resume.current = at;
    },
  };
}

export type PdfFind = ReturnType<typeof usePdfFind>;
