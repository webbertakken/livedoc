'use client';

// The lines and shapes of the shape tools made into marks (docs/specs/035-pdf-documents/marks.md "Making a mark"): each
// drag let go, and each corner tool's shape ended, is one step of the person's undo, in its kind's look; a press alone makes nothing.
// In Editing, a Line, a Rectangle, an Ellipse or a Polygon is page content instead (objects.md "Shapes": How it is
// drawn), handed to `toContent`.
import { useCallback } from 'react';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import type { MarkLooks } from './pdf-mark-looks';
import { addShape, SHAPE_NAMES, type ToolShape } from './pdf-shape';
import type { ToolLook } from './pdf-tool-look';
import { TOO_MANY_MARKS_COPY } from './pdf-surface-copy';
import type { PdfDocumentOpen } from './usePdfDocument';

type Ready = Pick<
  Extract<PdfDocumentOpen, { phase: 'ready' }>,
  'pages' | 'storedFile' | 'binding' | 'undo' | 'storedPages'
>;

export function usePdfShapes({
  ready,
  author,
  authorKey,
  looks,
  onProblem,
  toContent,
}: {
  ready: Ready | null;
  author: string;
  // The author key this session holds (marks.md "Share roles"): what makes a mark made here its own.
  authorKey: string | null;
  // Each kind's look now.
  looks: MarkLooks;
  onProblem: (problem: string | null) => void;
  // Makes a line or shape page content in its kind's look: whether it took it; none while marks are made.
  toContent?: ((index: number, shape: ToolShape, look: ToolLook) => boolean) | null;
}) {
  return useCallback(
    (index: number, shape: ToolShape | null) => {
      const page = ready?.pages[index];
      if (!ready || !page) return;
      if (shape && toContent?.(index, shape, looks[shape.kind])) return;
      const made = ready.undo.step({ page: page.name }, () =>
        addShape(
          ready.binding.doc,
          {
            page: page.name,
            stored: { blob: ready.storedFile, pages: ready.storedPages.length },
            turn: page.rotation,
          },
          shape,
          {
            author,
            authorKey,
            now: Date.now(),
            id: crypto.randomUUID(),
            look: looks[shape?.kind ?? 'line'],
          },
        ),
      );
      if (made.ok) {
        debugLog(`[pdf] mark-added kind=${made.mark.kind}`);
        track('Pdf', 'Added', `Mark.${SHAPE_NAMES[shape!.kind]}`);
        onProblem(null);
      } else if (made.reason === 'pdf_too_many_marks') {
        debugLog('[pdf] limit-refused name=pdf_too_many_marks');
        onProblem(TOO_MANY_MARKS_COPY);
      } else debugLog(`[pdf] mark-refused name=${made.reason}`);
    },
    [ready, author, authorKey, looks, onProblem, toContent],
  );
}
