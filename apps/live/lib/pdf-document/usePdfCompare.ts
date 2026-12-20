'use client';

// Tools > Compare on a PDF's surface (docs/specs/035-pdf-documents/document-tools.md "Comparing"): everyone's who may
// read both. The item opens the dialog; a PDF file chosen is the left side and this PDF now, its bake, the right; each
// opens in an engine of its own, a protected one asking its password in the dialog; their texts are read and compared
// in the right side's worker, and the view opens over the window. Too different, or unreadable, is said in the dialog.
// Cancel, or closing the view, ends both engines; a comparison cancelled meanwhile is never shown.
import { useCallback, useMemo, useRef, useState } from 'react';
import type { PdfEngineClient, PdfEngineStop } from './pdf-engine-client';
import { chosenOf } from './chosen-file';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { bakeForDownload } from './download-pdf';

/** What this PDF now is baked from, as Download > PDF bakes it. */
export type CompareNow = Parameters<typeof bakeForDownload>[0];
import {
  compareCut,
  compareSides,
  compareSummary,
  openSide,
  PDF_COMPARE_COPY,
  readSideTexts,
  unlockSide,
  type CompareEngine,
  type CompareSide,
  type SideOpened,
} from './pdf-compare';
import { COMPARE } from './pdf-menus';

type Side = 'left' | 'right';

/** Where the dialog is: choosing (with what stopped the last try), comparing, or asking a side's password. */
export type CompareAsking =
  | { readonly step: 'choosing'; readonly problem: string | null }
  | { readonly step: 'comparing' }
  | {
      readonly step: 'password';
      readonly side: Side;
      readonly name: string;
      readonly wrong: boolean;
    };

/** A comparison shown over the window. */
export type PdfCompareShown = {
  readonly left: CompareSide;
  readonly right: CompareSide;
  readonly differences: Extract<
    Awaited<ReturnType<typeof compareSides>>,
    { ok: true }
  >['differences'];
  readonly rows: Extract<Awaited<ReturnType<typeof compareSides>>, { ok: true }>['rows'];
  readonly line: string;
  readonly summary: string;
  readonly cut: boolean;
};

export type PdfComparing = {
  /** The dialog; null while it is closed. */
  readonly asking: CompareAsking | null;
  readonly chooseFile: (files: readonly File[]) => void;
  readonly unlock: (password: string) => void;
  readonly cancel: () => void;
  /** The view; null while none is open. */
  readonly shown: PdfCompareShown | null;
  readonly close: () => void;
};

export type CompareEngineClient = CompareEngine & Pick<PdfEngineClient, 'terminate'>;

// A comparison under way: its two engines, the bytes each opens, and each side's pages once open.
type Run = {
  readonly id: number;
  readonly names: Record<Side, string>;
  readonly engines: Record<Side, CompareEngineClient>;
  readonly opened: Partial<Record<Side, SideOpened>>;
};

const SIDES: readonly Side[] = ['left', 'right'];

export function usePdfCompare({
  now,
  startEngine,
}: {
  /** This PDF now, every live change baked in when read; null until the PDF is open. */
  now: CompareNow | null;
  startEngine: (onStopped: (reason: PdfEngineStop) => void) => CompareEngineClient;
}): { actions: OfficeActions; comparing: PdfComparing } {
  const readNow = useMemo(() => (now ? () => bakeForDownload(now) : null), [now]);
  const [asking, setAsking] = useState<CompareAsking | null>(null);
  const [shown, setShown] = useState<PdfCompareShown | null>(null);
  const run = useRef<Run | null>(null);
  const runs = useRef(0);

  const end = useCallback((ending: Run | null) => {
    if (!ending) return;
    for (const side of SIDES) ending.engines[side].terminate();
    if (run.current === ending) run.current = null;
  }, []);

  const stop = useCallback(
    (problem: string | null) => {
      end(run.current);
      setAsking(problem === null ? null : { step: 'choosing', problem });
    },
    [end],
  );

  // Once both sides are open: their texts read, compared, and the view opened.
  const finish = useCallback(
    async (current: Run) => {
      const pagesOf = (side: Side) => {
        const opened = current.opened[side];
        return opened?.outcome === 'open' ? opened.pages : null;
      };
      const [leftPages, rightPages] = [pagesOf('left'), pagesOf('right')];
      if (!leftPages || !rightPages) return;
      setAsking({ step: 'comparing' });
      const sideOf = async (side: Side, pages: CompareSide['pages']): Promise<CompareSide> => ({
        name: current.names[side],
        engine: current.engines[side],
        pages,
        texts: await readSideTexts(current.engines[side], pages.length),
      });
      const [left, right] = await Promise.all([
        sideOf('left', leftPages),
        sideOf('right', rightPages),
      ]);
      const compared = await compareSides(left, right);
      if (run.current !== current) return;
      if (!compared) return stop(PDF_COMPARE_COPY.unreadable);
      if (!compared.ok) return stop(PDF_COMPARE_COPY.tooDifferent);
      track('Pdf', 'Opened', 'Compare.File');
      setAsking(null);
      setShown({
        left,
        right,
        rows: compared.rows,
        differences: compared.differences,
        line: PDF_COMPARE_COPY.line(left.name),
        summary: compareSummary(compared.differences),
        cut: compareCut(left, right),
      });
    },
    [stop],
  );

  // What follows a side opening: the next password asked, a side unread said, or the comparison made.
  const next = useCallback(
    (current: Run) => {
      if (run.current !== current) return;
      for (const side of SIDES) {
        const opened = current.opened[side];
        if (opened?.outcome === 'unreadable') {
          debugLog(`[pdf] compare-failed side=${side} reason=unreadable`);
          return stop(PDF_COMPARE_COPY.unreadable);
        }
      }
      for (const side of SIDES) {
        const opened = current.opened[side];
        if (opened?.outcome === 'password')
          return setAsking({
            step: 'password',
            side,
            name: current.names[side],
            wrong: opened.wrong,
          });
      }
      void finish(current);
    },
    [finish, stop],
  );

  const compareWith = useCallback(
    async (name: string, bytes: Promise<Uint8Array<ArrayBuffer>>) => {
      if (!readNow) return;
      end(run.current);
      runs.current += 1;
      const current: Run = {
        id: runs.current,
        names: { left: name, right: PDF_COMPARE_COPY.now },
        engines: {
          left: startEngine((reason) =>
            debugLog(`[pdf] compare-failed side=left reason=${reason}`),
          ),
          right: startEngine((reason) =>
            debugLog(`[pdf] compare-failed side=right reason=${reason}`),
          ),
        },
        opened: {},
      };
      run.current = current;
      setAsking({ step: 'comparing' });
      try {
        const now = await readNow();
        if (!now.ok) {
          debugLog(`[pdf] compare-failed side=right reason=${now.refusal}`);
          if (run.current === current) stop(PDF_COMPARE_COPY.unreadable);
          return;
        }
        const sides = { left: await bytes, right: now.bytes };
        await Promise.all(
          SIDES.map(async (side) => {
            current.opened[side] = await openSide(current.engines[side], sides[side]);
          }),
        );
      } catch (error) {
        debugLog('[pdf] compare-failed side=left reason=unread', String(error));
        if (run.current === current) stop(PDF_COMPARE_COPY.unreadable);
        return;
      }
      next(current);
    },
    [readNow, startEngine, end, stop, next],
  );

  const chooseFile = useCallback(
    (files: readonly File[]) => {
      const file = files[0];
      if (!file) return;
      const chosen = chosenOf(file);
      void compareWith(chosen.name, chosen.bytes());
    },
    [compareWith],
  );

  const unlock = useCallback(
    (password: string) => {
      const current = run.current;
      if (!current || asking?.step !== 'password') return;
      const { side } = asking;
      setAsking({ step: 'comparing' });
      void unlockSide(current.engines[side], password).then((opened) => {
        current.opened[side] = opened;
        next(current);
      });
    },
    [asking, next],
  );

  const close = useCallback(() => {
    end(run.current);
    setShown(null);
  }, [end]);

  const actions: OfficeActions = useMemo(
    () =>
      readNow ? { [COMPARE]: { run: () => setAsking({ step: 'choosing', problem: null }) } } : {},
    [readNow],
  );

  return {
    actions,
    comparing: { asking, chooseFile, unlock, cancel: () => stop(null), shown, close },
  };
}
