'use client';

// The Pinned file tool (docs/specs/035-pdf-documents/marks.md "Making a mark": A Pinned file): Insert > Pinned file…
// asks for a file, sends it as the person's own, then takes the tool in hand holding it; a press places its paperclip,
// one step of undo, and Select is in hand again. Taking any other tool, or Escape, lets the file go, nothing made.
import { useCallback, useMemo, useState } from 'react';
import type { PagePoint, PageReading, PinnedFile } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import { TOOL_PINNED_FILE } from './pdf-menus';
import {
  addPinnedFile,
  PINNED_FILE_COPY,
  sendPinnedFile,
  type ChosenFile,
} from './pdf-pinned-file';
import { TOO_MANY_MARKS_COPY } from './pdf-surface-copy';
import type { PdfPageTool } from './usePdfMarkTools';
import type { PdfCustomStampsHome } from './usePdfCustomStamps';
import type { PdfDocumentOpen } from './usePdfDocument';
import type { PdfPageStamping } from './usePdfStampTool';

type Ready = Pick<
  Extract<PdfDocumentOpen, { phase: 'ready' }>,
  'binding' | 'pages' | 'storedFile' | 'undo' | 'storedPages'
>;

/** Asks the person for one file of any type; null where they chose none. */
export function chooseFile(): Promise<ChosenFile | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      resolve(
        file
          ? {
              name: file.name,
              type: file.type,
              size: file.size,
              bytes: async () => new Uint8Array(await file.arrayBuffer()),
            }
          : null,
      );
    });
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}

export function usePdfPinnedFileTool({
  ready,
  author,
  authorKey,
  home,
  offered,
  inHand,
  pickTool,
  onProblem,
  choose = chooseFile,
}: {
  ready: Ready | null;
  author: string;
  authorKey: string | null;
  /** Where the person's files are sent; null where none may be (no file storage). */
  home: PdfCustomStampsHome | null;
  /** Whether the tool may be taken now: an open PDF, in Reviewing, for a session that reviews. */
  offered: boolean;
  inHand: PdfPageTool;
  pickTool: (tool: PdfPageTool) => void;
  onProblem: (problem: string | null) => void;
  choose?: () => Promise<ChosenFile | null>;
}) {
  const [held, setHeld] = useState<PinnedFile | null>(null);
  // Another tool taken, or Escape: the file let go, nothing made.
  const holding = inHand === 'pinned' && held !== null;
  if (inHand !== 'pinned' && held) {
    setHeld(null);
    debugLog('[pdf] pinned-file-let-go');
  }

  const take = useCallback(async () => {
    if (!home) return;
    const chosen = await choose();
    if (!chosen) return;
    debugLog(`[pdf] pinned-file-chosen bytes=${chosen.size}`);
    const sent = await sendPinnedFile(chosen, home.send);
    if (!sent.ok) {
      debugLog(`[pdf] pinned-file-refused reason=${sent.reason}`);
      return onProblem(PINNED_FILE_COPY[sent.reason]);
    }
    onProblem(null);
    setHeld(sent.file);
    pickTool('pinned');
  }, [home, choose, onProblem, pickTool]);

  const onStamp = useCallback(
    async (index: number, at: PagePoint, reading: PageReading): Promise<string | null> => {
      const page = ready?.pages[index];
      if (!ready || !page || !held) return null;
      const made = ready.undo.step({ page: page.name }, () =>
        addPinnedFile(
          ready.binding.doc,
          {
            page: page.name,
            stored: { blob: ready.storedFile, pages: ready.storedPages.length },
            reading,
          },
          at,
          { author, authorKey, now: Date.now(), id: crypto.randomUUID() },
          held,
        ),
      );
      setHeld(null);
      pickTool('select');
      if (made.ok) {
        debugLog('[pdf] mark-added kind=pinned');
        track('Pdf', 'Added', 'Mark.PinnedFile');
        onProblem(null);
        return made.mark.id;
      }
      debugLog(`[pdf] mark-refused name=${made.reason}`);
      if (made.reason === 'pdf_too_many_marks') onProblem(TOO_MANY_MARKS_COPY);
      return null;
    },
    [ready, held, author, authorKey, pickTool, onProblem],
  );

  const stamping = useMemo<PdfPageStamping | null>(
    () => (holding ? { onStamp } : null),
    [holding, onStamp],
  );
  const actions = useMemo<OfficeActions>(
    () =>
      offered && home ? { [TOOL_PINNED_FILE]: { run: () => void take(), checked: holding } } : {},
    [offered, home, take, holding],
  );
  return { actions, stamping };
}
