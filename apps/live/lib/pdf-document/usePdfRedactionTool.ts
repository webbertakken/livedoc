'use client';

// The Mark for redaction tool (docs/specs/035-pdf-documents/redaction-and-protection.md "Marking"): Tools > Redact >
// Mark for redaction, or ⇧Y, Editing's for an Editor. Taken with text selected, the selection is marked at once and
// the tool in hand left as it was; else it is taken in hand: a drag across text marks that text, a drag begun on no
// text marks the area it spans. Each mark is one step of the person's undo, and nothing is removed until applied.
import { useCallback, useMemo } from 'react';
import type { TextSelection, TextMarkLook } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import { REDACT_MARK } from './pdf-menus';
import type { PdfAreaMarking } from './pdf-area-highlight';
import {
  addRedaction,
  areaCovered,
  type RedactionCovered,
  type RedactionHow,
} from './pdf-redaction-mark';
import { TOO_MANY_MARKS_COPY } from './pdf-surface-copy';
import type { PdfDocumentOpen } from './usePdfDocument';
import type { PdfPageTool } from './usePdfMarkTools';
import type { PdfTextSelected } from './usePdfTextSelection';

type Ready = Pick<
  Extract<PdfDocumentOpen, { phase: 'ready' }>,
  'binding' | 'pages' | 'storedFile' | 'undo' | 'storedPages'
>;

export function usePdfRedactionTool({
  ready,
  offered,
  author,
  authorKey,
  look,
  selected,
  clearSelection,
  inHand,
  pickTool,
  onProblem,
}: {
  ready: Ready | null;
  /** Whether the tool may be taken now: an open PDF, in Editing, for an Editor. */
  offered: boolean;
  author: string;
  authorKey: string | null;
  /** The tool's look: its outline's colour. */
  look: TextMarkLook;
  /** The text selected on the pages, which taking the tool marks at once. */
  selected: PdfTextSelected | null;
  clearSelection: () => void;
  inHand: PdfPageTool;
  pickTool: (tool: PdfPageTool) => void;
  onProblem: (problem: string | null) => void;
}) {
  /** One redaction mark over what is covered on a page: one step of the person's undo. */
  const mark = useCallback(
    (index: number, covered: RedactionCovered, how: RedactionHow) => {
      const page = ready?.pages[index];
      if (!ready || !page || !offered) return;
      const made = ready.undo.step({ page: page.name }, () =>
        addRedaction(
          ready.binding.doc,
          { page: page.name, stored: { blob: ready.storedFile, pages: ready.storedPages.length } },
          covered,
          { author, authorKey, now: Date.now(), id: crypto.randomUUID() },
          look,
        ),
      );
      if (made.ok) {
        debugLog(`[pdf] mark-added kind=redaction how=${how.toLowerCase()}`);
        track('Pdf', 'Added', `RedactionMark.${how}`);
        onProblem(null);
      } else if (made.reason === 'pdf_too_many_marks') {
        debugLog('[pdf] limit-refused name=pdf_too_many_marks');
        onProblem(TOO_MANY_MARKS_COPY);
      }
    },
    [ready, offered, author, authorKey, look, onProblem],
  );

  /** The tool chosen: the selection marked at once where there is one, else the tool taken in hand. */
  const take = useCallback(() => {
    if (!offered) return;
    if (!selected) return pickTool('redaction');
    mark(selected.page, { quads: selected.quads, text: selected.text }, 'Text');
    clearSelection();
  }, [offered, selected, pickTool, mark, clearSelection]);

  const actions = useMemo<OfficeActions>(
    () => (offered ? { [REDACT_MARK]: { run: take, checked: inHand === 'redaction' } } : {}),
    [offered, take, inHand],
  );

  return {
    actions,
    take,
    /** A drag across a page's text with the tool in hand: that text marked. */
    markText: useCallback(
      (index: number, selection: TextSelection) =>
        mark(index, { quads: selection.quads, text: selection.text }, 'Text'),
      [mark],
    ),
    /** A drag begun on no text with the tool in hand: the area it spans marked, with the text under it. */
    areas: useMemo<PdfAreaMarking>(
      () => ({
        overText: true,
        look: null,
        mark: (index, area, text) => mark(index, areaCovered(area, text), 'Area'),
      }),
      [mark],
    ),
  };
}
