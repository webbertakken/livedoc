'use client';

// The fill marks' tools (docs/specs/035-pdf-documents/fields.md "Placing a fill mark", "The page's lines and boxes"):
// a press on a page with Tick, Cross, Dot, Circle or Line in hand places that fill mark, sized to the page's box the
// press lands in or centred on it, one step of the person's undo. A page's lines and boxes are asked of the engine
// once, as its first press needs them; a page whose could not be read places the mark as in no box. The tool in hand
// is usePdfMarkTools'; the Fill mark control's actions are usePdfToolControl's.
import { useCallback, useMemo } from 'react';
import {
  FILL_MARK_LABELS,
  FillMark,
  type FillTextOpening,
  type PagePoint,
  PageReading,
  PageRules,
  type PdfEngine,
  type PdfLimitRefusal,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { fillMarkOf, isPlacedFillTool } from './pdf-fill-pick';
import { addMadeMark } from './pdf-mark-add';
import { TOO_MANY_MARKS_COPY } from './pdf-surface-copy';
import type { PdfDocumentOpen } from './usePdfDocument';
import type { PdfPageTool } from './usePdfMarkTools';
import type { PdfRulesOf } from './usePdfPageRules';
import type { PdfPageStamping } from './usePdfStampTool';

type Ready = Pick<
  Extract<PdfDocumentOpen, { phase: 'ready' }>,
  'pages' | 'storedFile' | 'binding' | 'undo' | 'storedPages'
>;

/** What reads a page's lines and boxes and the look of its text: the open PDF's engine. */
export type PdfRulesReader = Pick<PdfEngine, 'pageRules' | 'textLookAt'>;

export function usePdfFillTool({
  ready,
  engine,
  rulesOf,
  author,
  authorKey,
  inHand,
  onProblem,
}: {
  ready: Ready | null;
  // The engine of the open PDF, for the look of a page's text; null before it is.
  engine: Pick<PdfEngine, 'textLookAt'> | null;
  // Each page's lines and boxes (usePdfPageRules.ts); null for a page whose could not be read, or before it is open.
  rulesOf: PdfRulesOf;
  author: string;
  // The author key this session holds (marks.md "Share roles"): what makes a mark made here its own.
  authorKey: string | null;
  inHand: PdfPageTool;
  onProblem: (problem: string | null) => void;
}) {
  const onStamp = useCallback(
    (index: number, onPage: PagePoint, reading: PageReading): Promise<string | null> => {
      if (!isPlacedFillTool(inHand)) return Promise.resolve(null);
      const kind = fillMarkOf(inHand);
      return rulesOf(index)
        .then((rules): string | null => {
          const page = ready?.pages[index];
          if (!ready || !page) {
            debugLog(`[pdf] mark-refused name=no_page page=${index + 1}`);
            return null;
          }
          // Reckoned as the page reads, then placed back on it (marks.md "On a page the file turns").
          const at = PageReading.fromPage(reading, onPage);
          const box = rules ? FillMark.boxAt(FillMark.rulesAsRead(rules, reading), at) : null;
          const made = FillMark.place(kind, at, box, {
            id: crypto.randomUUID(),
            page: page.name,
            author,
            authorKey,
            createdAt: Date.now(),
          });
          const mark = made && FillMark.onPage(made, reading);
          const refusal: PdfLimitRefusal | 'no_mark' | null = mark
            ? ready.undo.step({ page: page.name }, () =>
                addMadeMark(
                  ready.binding.doc,
                  { blob: ready.storedFile, pages: ready.storedPages.length },
                  mark,
                ),
              )
            : 'no_mark';
          if (refusal === 'pdf_too_many_marks') {
            debugLog('[pdf] limit-refused name=pdf_too_many_marks');
            onProblem(TOO_MANY_MARKS_COPY);
            return null;
          }
          if (refusal || !mark) {
            debugLog(`[pdf] mark-refused name=${refusal ?? 'no_mark'}`);
            return null;
          }
          debugLog(`[pdf] fill-mark-added kind=${kind} boxed=${box !== null}`);
          track('Pdf', 'Added', `FillMark.${FILL_MARK_LABELS[kind]}`);
          onProblem(null);
          return mark.id;
        })
        .catch((error: unknown) => {
          debugLog(`[pdf] fill-mark-failed kind=${kind} ${String(error)}`);
          return null;
        });
    },
    [inHand, rulesOf, ready, author, authorKey, onProblem],
  );

  const stamping = useMemo<PdfPageStamping | null>(
    () => (isPlacedFillTool(inHand) ? { onStamp } : null),
    [inHand, onStamp],
  );
  /** How the fill marks' Text opens at a press (fields.md "Placing a fill mark": Text): set to the page's lines and
   *  boxes and its nearest text; either read failing, opened as though the page had none of it. `at` and the opening
   *  are as the page reads (marks.md "On a page the file turns"). */
  const openText = useCallback(
    async (index: number, at: PagePoint, reading: PageReading): Promise<FillTextOpening> => {
      const look = engine
        ? await engine
            .textLookAt(index, PageReading.toPage(reading, at))
            .catch((error: unknown) => {
              debugLog(`[pdf] text-look-failed page=${index + 1} ${String(error)}`);
              return null;
            })
        : null;
      const rules = FillMark.rulesAsRead((await rulesOf(index)) ?? PageRules.none(), reading);
      const opened = FillMark.textAt(rules, look, at, PageReading.box(reading));
      debugLog(
        `[pdf] fill-text-opened at=${opened.at} face=${look?.face ?? 'none'} size=${Math.round(opened.size * 10) / 10}`,
      );
      return opened;
    },
    [engine, rulesOf],
  );

  return { stamping, openText };
}
