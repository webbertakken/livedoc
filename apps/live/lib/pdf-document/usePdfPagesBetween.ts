'use client';

// Pasting pages held in another PDF document (docs/specs/035-pdf-documents/organising-pages.md "Moving and
// duplicating": Between two PDF documents): an Editor's, in Editing, where the deployment keeps files. The pages are
// read from the document they came from, kept as a blob of this one and inserted at the gap pasted or dropped on, as Insert
// from a LiveDoc document inserts them: one undo step, through Editing's question on a signed file, said as Insert
// says it. A cut pasted so asks the document it came from to delete them; where it is not open, they stay there too.
import { useCallback, useMemo, useRef } from 'react';
import { useToast } from '@/hooks/ui/useToast';
import { debugLog } from '@/lib/debug-log';
import type { FieldPictureSend } from './pdf-field-picture';
import { keepInsertFile, PdfInsertFromPdfCopy } from './pdf-insert-from-pdf';
import { PdfPageClipboardCopy } from './usePdfPageClipboard';
import {
  browserHeldPagesDeps,
  PdfPagesBetweenCopy,
  readHeldPages,
  type HeldPagesDeps,
} from './pdf-pages-between';
import type { HeldPages, PdfPagesHeld } from './pdf-pages-held';
import { insertPdfFilePages } from './pdf-page-insert';
import type { PdfDocumentOpen } from './usePdfDocument';
import type { PdfPageInserts } from './usePdfPageInserts';

type Ready = Extract<PdfDocumentOpen, { phase: 'ready' }>;

/** Puts pages held in another PDF document at the gap `to` (0 before the first); null where they may not go here. */
export type PdfPagesBetween = ((held: HeldPages, to: number) => Promise<void>) | null;

export function usePdfPagesBetween({
  ready,
  inserts,
  send,
  store,
  deps: depsGiven,
}: {
  ready: Ready | null;
  // The inserts of the pages: Editing's question on a signed file, and what an insert says.
  inserts: Pick<PdfPageInserts, 'canInsert' | 'guard' | 'land'>;
  // Keeps the pages as a blob of the document; null where the deployment keeps no files.
  send: FieldPictureSend | null;
  // Where held pages are kept: a cut pasted here is let go of, and taken from where it came.
  store: Pick<PdfPagesHeld, 'drop' | 'take'>;
  // How the other document is read; the browser's where none is given.
  deps?: HeldPagesDeps;
}): PdfPagesBetween {
  const toast = useToast();
  const deps = useMemo(() => depsGiven ?? browserHeldPagesDeps(), [depsGiven]);
  // A paste being read: a second waits for the first.
  const pasting = useRef(false);
  const offered = inserts.canInsert && send !== null && ready !== null;

  const paste = useCallback(
    async (held: HeldPages, to: number) => {
      if (!ready || !send || pasting.current) return;
      const { name } = held.from;
      if (!held.copyOut) {
        debugLog('[pdf] pages-refused reason=not-copied-out');
        toast.error(PdfPagesBetweenCopy.notCopiedOut(name));
        return;
      }
      pasting.current = true;
      const started = Date.now();
      try {
        const read = await readHeldPages(held, deps);
        if (!read.ok) {
          if (read.reason === 'gone') toast.info(PdfPageClipboardCopy.nothingHeld);
          else toast.error(PdfPagesBetweenCopy[read.reason](name));
          return;
        }
        const file = { name, bytes: read.bytes, pages: read.count, password: null, lock: null };
        const kept = await keepInsertFile(file, ready.engine, send);
        if (!kept.ok) {
          toast.error(kept.said);
          return;
        }
        // A gap past the pages shown since the paste began takes nothing.
        if (to > ready.pages.length) return;
        const where = to === 0 ? 'before' : 'after';
        const at = to === 0 ? 0 : to - 1;
        // A cut is held once: the pages it moved are here now.
        if (held.op === 'cut') store.drop(held.id);
        inserts.guard(() => {
          const inserted = insertPdfFilePages(
            {
              doc: ready.binding.doc,
              undo: ready.undo,
              storedPages: ready.storedPages,
              pages: ready.pages,
            },
            at,
            where,
            kept.key,
            Array.from({ length: read.count }, (_, index) => index),
            { source: 'LiveDoc' },
          );
          inserts.land(inserted, () => PdfInsertFromPdfCopy.inserted(read.count, where, at));
          if (!inserted?.ok) return;
          const moved = held.op === 'cut';
          debugLog(
            `[pdf] pages-pasted from=other count=${read.count} moved=${moved} ms=${Date.now() - started}`,
          );
          if (!moved) return;
          void store.take(held).then((taken) => {
            if (taken) return;
            debugLog('[pdf] pages-refused reason=source-closed');
            toast.info(PdfPagesBetweenCopy.stayed(name));
          });
        });
      } finally {
        pasting.current = false;
      }
    },
    [ready, send, deps, toast, inserts, store],
  );

  return offered ? paste : null;
}
