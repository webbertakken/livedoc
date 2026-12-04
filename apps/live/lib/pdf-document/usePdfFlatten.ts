'use client';

// Tools > Flatten on a PDF's surface (docs/specs/035-pdf-documents/document-tools.md "Flattening"): an Editor's act, in
// the room or in This Browser. Each of Marks, Fields and Both opens the dialog; Flatten runs the flattening (pdf-flatten.ts) and says how
// it went: nothing to flatten, refused for a change meanwhile, or not written. Done, every surface is told of the new
// stored file, which this one opens as any other does.
import { useCallback, useMemo, useState } from 'react';
import type { FlattenOptions, FlattenTarget } from '@livedoc/pdf-documents';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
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
            [FLATTEN_MARKS]: { run: () => setAsking('marks') },
            [FLATTEN_FIELDS]: { run: () => setAsking('fields') },
            [FLATTEN_BOTH]: { run: () => setAsking('both') },
          }
        : {},
    [deps],
  );

  return {
    actions,
    flattening: {
      asking,
      busy,
      flatten,
      cancel: () => {
        if (!busy) setAsking(null);
      },
    },
  };
}
