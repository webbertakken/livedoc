'use client';

// Tools > Reduce file size on a PDF's surface (docs/specs/035-pdf-documents/document-tools.md "Reducing's dialog"): an Editor's
// act, in the room or in This Browser. The item opens the dialog (Editing's question first on a signed file); Reduce
// makes the rewrite (pdf-reduce.ts) and shows it: smaller, with Keep and Cancel, or no smaller, to close. Keep asks for
// it to be the stored file, which every surface then opens as any other; a failure or refusal is said and closes.
import { useCallback, useMemo, useState } from 'react';
import type { ReducePreset, ReduceSettings } from '@livedoc/pdf-documents';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import { BAKE_FAILED_COPY } from './download-pdf';
import { REDUCE_FILE_SIZE } from './pdf-menus';
import {
  keepReduced,
  REDUCE_CHANGED,
  reduceStoredFile,
  type PdfReduceDeps,
  type ReduceAttempt,
} from './pdf-reduce';
import { usePdfSignedFirst } from './usePdfSignedFirst';

/** What a kept reduction is counted as, by its preset. */
const REDUCED: Readonly<Record<ReducePreset, string>> = {
  light: 'Reduced.Light',
  balanced: 'Reduced.Balanced',
  smallest: 'Reduced.Smallest',
  advanced: 'Reduced.Advanced',
};

/** Where the dialog is: choosing a preset, making the rewrite, showing it, or keeping it. */
export type ReducePhase = 'choosing' | 'reducing' | 'smaller' | 'not-smaller' | 'keeping';

export type PdfReducing = {
  /** Where the dialog is; null when it is closed. */
  readonly phase: ReducePhase | null;
  /** The stored file's size and the rewrite's, once it is made. */
  readonly result: { readonly before: number; readonly after: number } | null;
  readonly invalidating: string | null;
  readonly editAnyway: () => void;
  readonly keepSigned: () => void;
  readonly reduce: (settings: ReduceSettings) => void;
  readonly keep: () => void;
  /** Cancel or close: nothing changes; not while a rewrite is made or kept. */
  readonly cancel: () => void;
};

type Made = Exclude<ReduceAttempt, { outcome: 'failed' }>;

export function usePdfReduce({
  deps,
  onProblem,
}: {
  // The room, or This Browser's, and the open file, for an Editor; null where reducing is not offered.
  deps: PdfReduceDeps | null;
  onProblem: (problem: string | null) => void;
}): { actions: OfficeActions; reducing: PdfReducing } {
  const [phase, setPhase] = useState<ReducePhase | null>(null);
  const [made, setMade] = useState<Made | null>(null);
  const open = useCallback(() => {
    setMade(null);
    setPhase('choosing');
  }, []);
  const signedFirst = usePdfSignedFirst<null>(deps, open);
  const ask = signedFirst.ask;
  const close = useCallback(() => {
    setMade(null);
    setPhase(null);
  }, []);

  const reduce = useCallback(
    (settings: ReduceSettings) => {
      if (!deps || phase !== 'choosing') return;
      setPhase('reducing');
      onProblem(null);
      void reduceStoredFile(deps, settings).then((attempt) => {
        if (attempt.outcome === 'failed') {
          onProblem(BAKE_FAILED_COPY);
          close();
          return;
        }
        setMade(attempt);
        setPhase(attempt.outcome);
      });
    },
    [deps, phase, onProblem, close],
  );

  const keep = useCallback(() => {
    if (!deps || phase !== 'smaller' || made?.outcome !== 'smaller') return;
    setPhase('keeping');
    void keepReduced(deps, made).then((outcome) => {
      if (outcome === 'kept') track('Pdf', 'Changed', REDUCED[made.preset]);
      else onProblem(outcome === 'changed' ? REDUCE_CHANGED : BAKE_FAILED_COPY);
      close();
    });
  }, [deps, phase, made, onProblem, close]);

  const actions: OfficeActions = useMemo(
    () => (deps ? { [REDUCE_FILE_SIZE]: { run: () => ask(null) } } : {}),
    [deps, ask],
  );

  return {
    actions,
    reducing: {
      phase,
      result: made ? { before: made.before, after: made.after } : null,
      invalidating: signedFirst.invalidating,
      editAnyway: signedFirst.editAnyway,
      keepSigned: signedFirst.keepSigned,
      reduce,
      keep,
      cancel: () => {
        if (phase !== 'reducing' && phase !== 'keeping') close();
      },
    },
  };
}
