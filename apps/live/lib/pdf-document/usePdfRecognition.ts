'use client';

// Tools > Recognise text on a PDF's surface (docs/specs/035-pdf-documents/scans.md "Recognising"): Reviewing's, so a
// Participant may. The item, or the scans notice's action, opens the dialog: the languages and the pages. Recognise
// starts the workers and reads the pages chosen that are scans, the page in view first, each page's words joining the
// live changes as it is read; the notice bar says how far it is, with Cancel, which keeps what is done. When it ends,
// what failed is said.
import { useCallback, useMemo, useRef, useState } from 'react';
import type * as Y from 'yjs';
import {
  PdfChange,
  PdfChangeset,
  type PageInfo,
  type PageName,
  type PdfEngine,
  type RecognisedPage,
} from '@livedoc/pdf-documents';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { RECOGNISE_TEXT } from './pdf-menus';
import { recognitionWorkers, startRecogniser, type Recogniser } from './pdf-recognition-client';
import { RECOGNITION_DATA, type RecognitionLanguage } from './pdf-recognition-languages';
import { runRecognition, type RecognitionSummary } from './pdf-recognition-run';
import { RECOGNITION_ERRORS, recognitionProblem } from './pdf-recognition-copy';
import type { PdfScans } from './usePdfScans';

/** Recognition's changes are no step of anyone's Undo: they change nothing of the page. */
export const PDF_RECOGNISED_ORIGIN = 'pdf-recognised';

export type PdfRecognising = {
  /** Whether the dialog is open. */
  readonly asking: boolean;
  /** While a run goes on: how many pages are done of how many. */
  readonly progress: { readonly done: number; readonly total: number } | null;
  readonly open: () => void;
  readonly close: () => void;
  /** Starts a run: the languages, and the pages by index (null for every scanned page). */
  readonly recognise: (
    languages: readonly RecognitionLanguage[],
    pages: readonly number[] | null,
  ) => void;
  readonly cancel: () => void;
};

/** The pages to read, the one in view first, then those after it, then those before. */
export function readingOrder(indexes: readonly number[], inView: number): number[] {
  const sorted = [...indexes].sort((a, b) => a - b);
  return [
    ...sorted.filter((index) => index >= inView),
    ...sorted.filter((index) => index < inView),
  ];
}

export function usePdfRecognition({
  engine,
  doc,
  pages,
  scans,
  page,
  may,
  onProblem,
  start = startRecogniser,
}: {
  engine: Pick<PdfEngine, 'drawPage'> | null;
  doc: Y.Doc | null;
  pages: readonly PageInfo[] | null;
  scans: PdfScans;
  // The page in view, by its index.
  page: number;
  // Whether this person may recognise (Reviewing's: an Editor or a Participant).
  may: boolean;
  onProblem: (problem: string | null) => void;
  start?: (size: number) => Recogniser;
}): { actions: OfficeActions; recognising: PdfRecognising } {
  const [asking, setAsking] = useState(false);
  const [progress, setProgress] = useState<PdfRecognising['progress']>(null);
  const running = useRef<{ recogniser: Recogniser; cancelled: boolean } | null>(null);

  const open = useCallback(() => {
    if (may && !running.current) setAsking(true);
  }, [may]);

  const write = useCallback(
    (name: PageName, recognised: RecognisedPage): boolean =>
      doc !== null &&
      PdfChangeset.apply(doc, [PdfChange.recognise(name, recognised)], PDF_RECOGNISED_ORIGIN).ok,
    [doc],
  );

  const recognise = useCallback(
    (languages: readonly RecognitionLanguage[], chosen: readonly number[] | null) => {
      setAsking(false);
      if (!engine || !doc || !pages || running.current || languages.length === 0) return;
      const waiting = new Set(scans.waiting);
      const indexes = (chosen ?? pages.map((_page, index) => index)).filter((index) =>
        waiting.has(pages[index]?.name as PageName),
      );
      if (indexes.length === 0) {
        onProblem(RECOGNITION_ERRORS.nothing);
        return;
      }
      const recogniser = start(recognitionWorkers(globalThis.navigator?.hardwareConcurrency));
      const run = { recogniser, cancelled: false };
      running.current = run;
      const started = performance.now();
      const codes = languages.join('+');
      onProblem(null);
      setProgress({ done: 0, total: indexes.length });
      track('Pdf', 'Started', 'Recognition');
      void runRecognition({
        engine,
        recogniser,
        pages: readingOrder(indexes, page).map((index) => ({
          index,
          name: pages[index]!.name,
          width: pages[index]!.width,
          dpi: scans.scans.get(pages[index]!.name)?.dpi ?? 0,
        })),
        languages: languages.map((code) => ({ code, url: RECOGNITION_DATA[code].href })),
        onProgress: (done, total) => {
          if (!run.cancelled) setProgress({ done, total });
        },
        write,
        onLoaded: (bytes, cached) =>
          debugLog(`[pdf] recognition-data loaded bytes=${bytes} cached=${cached}`),
        isCancelled: () => run.cancelled,
      }).then((summary: RecognitionSummary) => {
        recogniser.stop();
        running.current = null;
        setProgress(null);
        const ms = Math.round(performance.now() - started);
        if (summary.ended === 'load' || summary.ended === 'memory') {
          debugLog(`[pdf] recognition failed reason=${summary.ended}`);
          track('Pdf', 'Ended', 'Recognition.Failed');
        } else {
          debugLog(
            `[pdf] recognition pages=${summary.done} ms=${ms} workers=${recogniser.size} languages=${codes} low-confidence=${summary.lowConfidence}`,
          );
          if (summary.ended === 'cancelled') track('Pdf', 'Ended', 'Recognition.Cancelled');
          else track('Pdf', 'Ended', 'Recognition.Done');
        }
        onProblem(recognitionProblem(summary, indexes.length));
      });
    },
    [engine, doc, pages, scans, page, start, write, onProblem],
  );

  const cancel = useCallback(() => {
    const run = running.current;
    if (!run) return;
    run.cancelled = true;
    run.recogniser.stop();
  }, []);

  const actions: OfficeActions = useMemo(
    () => (may && engine ? { [RECOGNISE_TEXT]: { run: open } } : {}),
    [may, engine, open],
  );

  return {
    actions,
    recognising: { asking, progress, open, close: () => setAsking(false), recognise, cancel },
  };
}
