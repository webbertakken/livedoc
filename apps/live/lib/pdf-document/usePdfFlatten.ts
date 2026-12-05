'use client';

// Tools > Flatten on a PDF's surface (docs/specs/035-pdf-documents/document-tools.md "Flattening"): an Editor's act, in
// the room or in This Browser. Each of Marks, Fields and Both opens the dialog; Flatten runs the flattening (pdf-flatten.ts) and says how
// it went: nothing to flatten, refused for a change meanwhile, or not written. Done, every surface is told of the new
// stored file, which this one opens as any other does. On a signed file, Editing's question comes first (signing.md
// "Changes after a signature", fork F8): Edit anyway goes on to the dialog, kept for the stored file; Cancel stops.
import { useCallback, useMemo, useState } from 'react';
import type { FlattenOptions, FlattenTarget } from '@livedoc/pdf-documents';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { PdfEditAnyway } from './pdf-edit-anyway';
import { BAKE_FAILED_COPY } from './download-pdf';
import {
  FLATTEN_CHANGED,
  flattenStoredFile,
  NOTHING_TO_FLATTEN,
  type FlattenOutcome,
  type PdfFlattenDeps,
} from './pdf-flatten';
import { FLATTEN_BOTH, FLATTEN_FIELDS, FLATTEN_MARKS } from './pdf-menus';

/** What a flattening is counted as, by what it flattens. */
const FLATTENED = {
  marks: 'Flattened.Marks',
  fields: 'Flattened.Fields',
  both: 'Flattened.Both',
} as const;

/** What a person is told of a flattening that did not replace the file. */
const SAID: Readonly<Record<Exclude<FlattenOutcome, 'flattened'>, string>> = {
  nothing: NOTHING_TO_FLATTEN,
  changed: FLATTEN_CHANGED,
  failed: BAKE_FAILED_COPY,
};

export type PdfFlattening = {
  /** What the dialog asks to flatten; null when it is closed. */
  readonly asking: FlattenTarget | null;
  /** Editing's question before it, what it says; null when it is not asked. */
  readonly invalidating: string | null;
  /** Edit anyway: kept for the stored file, and on to the dialog. */
  readonly editAnyway: () => void;
  /** Cancel on the question: nothing changes. */
  readonly keepSigned: () => void;
  /** Whether a flattening is under way. */
  readonly busy: boolean;
  readonly flatten: (options: FlattenOptions) => void;
  readonly cancel: () => void;
};

export function usePdfFlatten({
  deps,
  onProblem,
}: {
  // The room, or This Browser's, and the open file, for an Editor; null where flattening is not offered.
  deps: PdfFlattenDeps | null;
  onProblem: (problem: string | null) => void;
}): { actions: OfficeActions; flattening: PdfFlattening } {
  const [asking, setAsking] = useState<FlattenTarget | null>(null);
  const [invalidating, setInvalidating] = useState<{
    target: FlattenTarget;
    sentence: string;
  } | null>(null);
  // A rewrite of a signed file is asked of first; the dialog straight away where it is not.
  const ask = useCallback(
    (target: FlattenTarget) => {
      const sentence = deps ? PdfEditAnyway.asks(deps.doc, deps.storedFile) : null;
      if (sentence) setInvalidating({ target, sentence });
      else setAsking(target);
    },
    [deps],
  );
  const [busy, setBusy] = useState(false);

  const flatten = useCallback(
    (options: FlattenOptions) => {
      if (!deps || !asking || busy) return;
      const target = asking;
      setBusy(true);
      onProblem(null);
      void flattenStoredFile(deps, target, options)
        .then((outcome) => {
          if (outcome === 'flattened') track('Pdf', 'Changed', FLATTENED[target]);
          else onProblem(SAID[outcome]);
        })
        .finally(() => {
          setBusy(false);
          setAsking(null);
        });
    },
    [deps, asking, busy, onProblem],
  );

  const actions: OfficeActions = useMemo(
    () =>
      deps
        ? {
            [FLATTEN_MARKS]: { run: () => ask('marks') },
            [FLATTEN_FIELDS]: { run: () => ask('fields') },
            [FLATTEN_BOTH]: { run: () => ask('both') },
          }
        : {},
    [deps, ask],
  );

  return {
    actions,
    flattening: {
      asking,
      busy,
      flatten,
      invalidating: invalidating?.sentence ?? null,
      editAnyway: () => {
        if (!invalidating || !deps) return;
        PdfEditAnyway.keep(deps.storedFile);
        debugLog('[pdf] invalidate-signatures choice=edit');
        track('Pdf', 'Selected', 'InvalidateSignatures.Edit');
        setInvalidating(null);
        setAsking(invalidating.target);
      },
      keepSigned: () => {
        if (!invalidating) return;
        debugLog('[pdf] invalidate-signatures choice=cancel');
        track('Pdf', 'Selected', 'InvalidateSignatures.Cancel');
        setInvalidating(null);
      },
      cancel: () => {
        if (!busy) setAsking(null);
      },
    },
  };
}
