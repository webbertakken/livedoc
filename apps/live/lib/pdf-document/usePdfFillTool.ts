'use client';

// The fill marks' tools (docs/specs/035-pdf-documents/fields.md "Placing a fill mark", "The page's lines and boxes"):
// a press on a page with Tick, Cross, Dot, Circle or Line in hand places that fill mark, sized to the page's box the
// press lands in or centred on it, one step of the person's undo. A page's lines and boxes are asked of the engine
// once, as its first press needs them; a page whose could not be read places the mark as in no box. The tool in hand
// is usePdfMarkTools'; the Fill mark control's actions are usePdfToolControl's.
import { useCallback, useMemo, useRef } from 'react';
import {
  FILL_MARK_LABELS,
  FillMark,
  type Box,
  type PagePoint,
  type PageRules,
  type PdfEngine,
  type PdfLimitRefusal,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { fillMarkOf, isFillTool } from './pdf-fill-pick';
import { addMadeMark } from './pdf-mark-add';
import { TOO_MANY_MARKS_COPY } from './pdf-surface-copy';
import type { PdfDocumentOpen } from './usePdfDocument';
import type { PdfPageTool } from './usePdfMarkTools';
import type { PdfPageStamping } from './usePdfStampTool';

type Ready = Pick<
  Extract<PdfDocumentOpen, { phase: 'ready' }>,
  'pages' | 'storedFile' | 'binding' | 'undo'
>;

/** What reads a page's lines and boxes: the open PDF's engine. */
export type PdfRulesReader = Pick<PdfEngine, 'pageRules'>;

export function usePdfFillTool({
  ready,
  engine,
  author,
  authorKey,
  inHand,
  onProblem,
}: {
  ready: Ready | null;
  // The engine of the open PDF; null before it is, when every fill mark is placed as in no box.
  engine: PdfRulesReader | null;
  author: string;
  // The author key this session holds (marks.md "Share roles"): what makes a mark made here its own.
  authorKey: string | null;
  inHand: PdfPageTool;
  onProblem: (problem: string | null) => void;
}) {
  // Each page's lines and boxes as read, by its place, for the engine they were read from; null where they failed.
  const read = useRef<{ by: PdfRulesReader | null; pages: Map<number, Promise<PageRules | null>> }>(
    {
      by: null,
      pages: new Map(),
    },
  );

  const rulesOf = useCallback(
    (index: number): Promise<PageRules | null> => {
      if (read.current.by !== engine) read.current = { by: engine, pages: new Map() };
      const kept = read.current.pages.get(index);
      if (kept) return kept;
      const asked = engine
        ? engine.pageRules(index).catch((error: unknown) => {
            debugLog(`[pdf] page-rules-failed page=${index + 1} ${String(error)}`);
            return null;
          })
        : Promise.resolve(null);
      read.current.pages.set(index, asked);
      return asked;
    },
    [engine],
  );

  const onStamp = useCallback(
    (index: number, at: PagePoint, _page: Box) => {
      if (!isFillTool(inHand)) return;
      const kind = fillMarkOf(inHand);
      void rulesOf(index)
        .then((rules) => {
          const page = ready?.pages[index];
          if (!ready || !page) return debugLog(`[pdf] mark-refused name=no_page page=${index + 1}`);
          const box = rules ? FillMark.boxAt(rules, at) : null;
          const mark = FillMark.place(kind, at, box, {
            id: crypto.randomUUID(),
            page: page.name,
            author,
            authorKey,
            createdAt: Date.now(),
          });
          const refusal: PdfLimitRefusal | 'no_mark' | null = mark
            ? ready.undo.step({ page: page.name }, () =>
                addMadeMark(
                  ready.binding.doc,
                  { blob: ready.storedFile, pages: ready.pages.length },
                  mark,
                ),
              )
            : 'no_mark';
          if (refusal === 'pdf_too_many_marks') {
            debugLog('[pdf] limit-refused name=pdf_too_many_marks');
            return onProblem(TOO_MANY_MARKS_COPY);
          }
          if (refusal) return debugLog(`[pdf] mark-refused name=${refusal}`);
          debugLog(`[pdf] fill-mark-added kind=${kind} boxed=${box !== null}`);
          track('Pdf', 'Added', `FillMark.${FILL_MARK_LABELS[kind]}`);
          onProblem(null);
        })
        .catch((error: unknown) =>
          debugLog(`[pdf] fill-mark-failed kind=${kind} ${String(error)}`),
        );
    },
    [inHand, rulesOf, ready, author, authorKey, onProblem],
  );

  const stamping = useMemo<PdfPageStamping | null>(
    () => (isFillTool(inHand) ? { onStamp } : null),
    [inHand, onStamp],
  );
  return { stamping };
}
