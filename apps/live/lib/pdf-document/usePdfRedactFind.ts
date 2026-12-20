'use client';

// Tools > Redact > Find text to redact (docs/specs/035-pdf-documents/redaction-and-protection.md "Finding text to
// redact"): an Editor's, in Editing. The panel on the right, where Find's results and Properties open: a search of
// words, a list or patterns over every page's text, its results listed by page and ticked, and Mark making a redaction
// mark of each ticked result, all one step of undo. Nothing searched leaves the browser.
import { useCallback, useMemo, useRef, useState } from 'react';
import type { RedactionMark, RedactionSearch } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import { changeableOnPage, type PdfChangeableStore } from './pdf-changeable-marks';
import { useMarkLooks } from './pdf-mark-looks';
import { jumpToMatch, type PdfMatchJump } from './pdf-match-jump';
import { REDACT_FIND } from './pdf-menus';
import type { PdfPageTexts } from './pdf-page-texts';
import {
  searchToRedact,
  type RedactionFindProgress,
  type RedactionFound,
} from './pdf-redaction-find';
import { addRedactions } from './pdf-redaction-mark';
import { TOO_MANY_MARKS_COPY } from './pdf-surface-copy';
import type { PdfDocumentOpen } from './usePdfDocument';

type Ready = Pick<
  Extract<PdfDocumentOpen, { phase: 'ready' }>,
  'binding' | 'pages' | 'storedFile' | 'undo' | 'storedPages'
>;

const NONE: ReadonlySet<string> = new Set();

export type PdfRedactFind = {
  /** Whether the panel shows now. */
  readonly open: boolean;
  readonly close: () => void;
  /** The search's results so far; null before a search. */
  readonly progress: RedactionFindProgress | null;
  /** The results ticked, by id. */
  readonly ticked: ReadonlySet<string>;
  /** The results marked here since the search. */
  readonly marked: ReadonlySet<string>;
  readonly search: (search: RedactionSearch) => void;
  readonly tick: (id: string, on: boolean) => void;
  readonly tickAll: () => void;
  readonly tickNone: () => void;
  /** Marks each ticked result. */
  readonly mark: () => void;
  readonly go: (result: RedactionFound) => void;
  // Changes each time a person opens the panel: focus moves into it.
  readonly focusNonce: number;
};

export function usePdfRedactFind({
  ready,
  offered,
  texts,
  marks,
  author,
  authorKey,
  jump,
  covered,
  onOpen,
  onProblem,
}: {
  ready: Ready | null;
  /** Whether Find text to redact is offered now: an open PDF, in Editing, for an Editor. */
  offered: boolean;
  /** The pages' text, searched. */
  texts: PdfPageTexts | null;
  /** The marks on the pages: a result a redaction mark covers is marked already. */
  marks: PdfChangeableStore | null;
  author: string;
  authorKey: string | null;
  /** Goes to a result's match, as Find goes to one. */
  jump: Omit<PdfMatchJump, 'pages'>;
  /** Whether another panel holds the right now: Find's results. */
  covered: boolean;
  /** The panel opened: whatever held the right gives it up. */
  onOpen: () => void;
  onProblem: (problem: string | null) => void;
}): { actions: OfficeActions; finding: PdfRedactFind } {
  const look = useMarkLooks().redaction;
  const [opened, setOpened] = useState(false);
  const [focusNonce, setFocusNonce] = useState(0);
  const [wasCovered, setWasCovered] = useState(covered);
  // Find's results taking the right close the panel; their closing does not open it again.
  if (covered !== wasCovered) {
    setWasCovered(covered);
    if (covered) setOpened(false);
  }
  const [progress, setProgress] = useState<RedactionFindProgress | null>(null);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(NONE);
  const [marked, setMarked] = useState<ReadonlySet<string>>(NONE);
  // The search under way: an older one stops at its next page.
  const searching = useRef(0);
  const open = opened && offered && ready !== null;

  const search = useCallback(
    (asked: RedactionSearch) => {
      if (!ready || !texts) return;
      const at = ++searching.current;
      const byPage = marks?.get();
      const marksOn = (index: number): readonly RedactionMark[] => {
        const page = ready.pages[index];
        if (!page || !byPage) return [];
        return changeableOnPage(byPage, page.name).marks.filter(
          (mark): mark is RedactionMark => mark.kind === 'redaction',
        );
      };
      setMarked(NONE);
      setTicked(NONE);
      setProgress({ results: [], searched: 0, more: false });
      void searchToRedact((index) => texts.read(index), ready.pages.length, asked, {
        marksOn,
        stopped: () => searching.current !== at,
        onProgress: (now) => {
          setProgress(now);
          // Every result starts ticked, but those a redaction mark covers already.
          setTicked(new Set(now.results.filter((result) => !result.marked).map(({ id }) => id)));
          if (now.searched === ready.pages.length || now.more)
            debugLog(
              `[pdf] redaction-found results=${now.results.length} pages=${new Set(now.results.map((r) => r.page)).size} by=${asked.by}`,
            );
        },
      });
    },
    [ready, texts, marks],
  );

  const results = progress?.results;
  const mark = useCallback(() => {
    if (!ready || !offered || !results) return;
    const chosen = results.filter((result) => ticked.has(result.id) && !marked.has(result.id));
    const first = chosen[0] && ready.pages[chosen[0].page];
    if (!first) return;
    const made = ready.undo.step({ page: first.name }, () =>
      addRedactions(
        ready.binding.doc,
        { blob: ready.storedFile, pages: ready.storedPages.length },
        chosen.map((result) => ({
          page: ready.pages[result.page]!.name,
          covered: { quads: result.quads, text: result.text },
        })),
        { author, authorKey, now: Date.now(), id: () => crypto.randomUUID() },
        look,
      ),
    );
    if (made.ok) {
      debugLog(`[pdf] mark-added kind=redaction how=found marks=${made.marks.length}`);
      track('Pdf', 'Added', 'RedactionMark.Found');
      onProblem(null);
      setMarked((before) => new Set([...before, ...chosen.map(({ id }) => id)]));
      setTicked(NONE);
    } else if (made.reason === 'pdf_too_many_marks') {
      debugLog('[pdf] limit-refused name=pdf_too_many_marks');
      onProblem(TOO_MANY_MARKS_COPY);
    } else debugLog(`[pdf] mark-refused kind=redaction how=found why=${made.reason}`);
  }, [ready, offered, results, ticked, marked, author, authorKey, look, onProblem]);

  const { engine, turns, jump: jumpTo } = jump;
  const pages = ready?.pages;
  const go = useCallback(
    (result: RedactionFound) =>
      pages && jumpToMatch({ engine, pages, turns, jump: jumpTo }, result.page, result.quads),
    [engine, pages, turns, jumpTo],
  );

  const actions = useMemo<OfficeActions>(
    () =>
      offered && ready
        ? {
            [REDACT_FIND]: {
              run: () => {
                if (opened) return setOpened(false);
                track('UI', 'Opened', 'PdfDocumentPanelFindToRedact');
                setOpened(true);
                setFocusNonce((n) => n + 1);
                onOpen();
              },
              checked: open,
            },
          }
        : {},
    [offered, ready, opened, open, onOpen],
  );

  return {
    actions,
    finding: {
      open,
      close: useCallback(() => setOpened(false), []),
      progress,
      ticked,
      marked,
      search,
      tick: useCallback(
        (id: string, on: boolean) =>
          setTicked((before) => {
            const next = new Set(before);
            if (on) next.add(id);
            else next.delete(id);
            return next;
          }),
        [],
      ),
      tickAll: useCallback(
        () =>
          setTicked(
            new Set(
              (results ?? [])
                .filter((result) => !result.marked && !marked.has(result.id))
                .map(({ id }) => id),
            ),
          ),
        [results, marked],
      ),
      tickNone: useCallback(() => setTicked(NONE), []),
      mark,
      go,
      focusNonce,
    },
  };
}
