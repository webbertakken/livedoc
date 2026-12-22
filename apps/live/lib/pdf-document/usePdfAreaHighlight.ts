'use client';

// The Highlight tool where there is no text (docs/specs/035-pdf-documents/marks.md "Kinds": Area highlight): a drag
// begun on no text, on a scan or a picture, with no text under it, highlights the area it spans in the tool's own look,
// one step of the person's undo.
import { useMemo } from 'react';
import type { TextMarkLook } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { addAreaHighlight, type PdfAreaMarking } from './pdf-area-highlight';
import { TOO_MANY_MARKS_COPY } from './pdf-surface-copy';
import type { PdfDocumentOpen } from './usePdfDocument';

type Ready = Pick<
  Extract<PdfDocumentOpen, { phase: 'ready' }>,
  'binding' | 'pages' | 'storedFile' | 'undo' | 'storedPages'
>;

/** What marks an area with Highlight in hand; null while it is not, or no mark may be made. */
export function usePdfAreaHighlight({
  ready,
  inHand,
  author,
  authorKey,
  look,
  onProblem,
}: {
  ready: Ready | null;
  /** Whether the Highlight tool is in hand. */
  inHand: boolean;
  author: string;
  authorKey: string | null;
  /** The Highlight tool's colour and opacity. */
  look: TextMarkLook;
  onProblem: (problem: string | null) => void;
}): PdfAreaMarking | null {
  return useMemo(() => {
    if (!ready || !inHand) return null;
    return {
      overText: false,
      look,
      mark: (index, area) => {
        const page = ready.pages[index];
        if (!page) return;
        const made = ready.undo.step({ page: page.name }, () =>
          addAreaHighlight(
            ready.binding.doc,
            {
              page: page.name,
              stored: { blob: ready.storedFile, pages: ready.storedPages.length },
            },
            area,
            { author, authorKey, now: Date.now(), id: crypto.randomUUID() },
            look,
          ),
        );
        if (made.ok) {
          debugLog('[pdf] mark-added kind=area');
          track('Pdf', 'Added', 'Mark.AreaHighlight');
          onProblem(null);
        } else if (made.reason === 'pdf_too_many_marks') {
          debugLog('[pdf] limit-refused name=pdf_too_many_marks');
          onProblem(TOO_MANY_MARKS_COPY);
        } else debugLog(`[pdf] mark-refused name=${made.reason}`);
      },
    };
  }, [ready, inHand, author, authorKey, look, onProblem]);
}
