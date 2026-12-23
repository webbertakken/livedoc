'use client';

// Tools > Include recognised text on a PDF's surface (docs/specs/035-pdf-documents/scans.md "Writing it into the
// file"): an Editor's act, in the room or in This Browser. The item, dimmed where no page holds recognised words,
// asks first (Editing's question before it on a signed file); Include bakes them in and asks for the bake as the
// stored file, which every surface then opens as any other; a failure or refusal is said and closes.
import { useCallback, useMemo, useState } from 'react';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import { BAKE_FAILED_COPY } from './download-pdf';
import {
  includeRecognisedText,
  INCLUDE_RECOGNISED_CHANGED,
  NO_RECOGNISED_TEXT,
} from './pdf-include-recognised';
import type { PdfRewriteDeps } from './pdf-rewrite';
import { INCLUDE_RECOGNISED_TEXT } from './pdf-menus';
import { usePdfSignedFirst } from './usePdfSignedFirst';

export type PdfIncludingRecognised = {
  /** Where the dialog is: asking, or including; null when it is closed. */
  readonly phase: 'asking' | 'including' | null;
  readonly invalidating: string | null;
  readonly editAnyway: () => void;
  readonly keepSigned: () => void;
  readonly include: () => void;
  /** Cancel or close: nothing changes; not while including. */
  readonly cancel: () => void;
};

export function usePdfIncludeRecognised({
  deps,
  holdsRecognised,
  onProblem,
}: {
  // The room, or This Browser's, and the open file, for an Editor; null where including is not offered.
  deps: PdfRewriteDeps | null;
  // Whether any page holds recognised words.
  holdsRecognised: boolean;
  onProblem: (problem: string | null) => void;
}): { actions: OfficeActions; including: PdfIncludingRecognised } {
  const [phase, setPhase] = useState<PdfIncludingRecognised['phase']>(null);
  const open = useCallback(() => setPhase('asking'), []);
  const signedFirst = usePdfSignedFirst<null>(deps, open);
  const ask = signedFirst.ask;

  const include = useCallback(() => {
    if (!deps || phase !== 'asking') return;
    setPhase('including');
    onProblem(null);
    void includeRecognisedText(deps).then((outcome) => {
      if (outcome === 'included') track('Pdf', 'Changed', 'RecognisedTextIncluded');
      else
        onProblem(
          outcome === 'none'
            ? NO_RECOGNISED_TEXT
            : outcome === 'changed'
              ? INCLUDE_RECOGNISED_CHANGED
              : BAKE_FAILED_COPY,
        );
      setPhase(null);
    });
  }, [deps, phase, onProblem]);

  const actions: OfficeActions = useMemo(
    () =>
      deps
        ? {
            [INCLUDE_RECOGNISED_TEXT]: holdsRecognised
              ? { run: () => ask(null) }
              : { run: () => {}, disabled: true, note: NO_RECOGNISED_TEXT },
          }
        : {},
    [deps, holdsRecognised, ask],
  );

  return {
    actions,
    including: {
      phase,
      invalidating: signedFirst.invalidating,
      editAnyway: signedFirst.editAnyway,
      keepSigned: signedFirst.keepSigned,
      include,
      cancel: () => {
        if (phase === 'asking') setPhase(null);
      },
    },
  };
}
