'use client';

// Tools > Protect > Remove hidden information on a PDF's surface (docs/specs/035-pdf-documents/
// redaction-and-protection.md "Its dialog"): an Editor's act. The item searches the bake (Editing's question first on a
// signed file) and opens the dialog on what was found; Remove takes the ticked rows away and replaces the stored file;
// a failure or refusal is said and closes. Cancel changes nothing, never while the search or the removal runs.
import { useCallback, useMemo, useState } from 'react';
import type { HiddenFound, HiddenRemoval } from '@livedoc/pdf-documents';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import { BAKE_FAILED_COPY } from './download-pdf';
import {
  findHiddenInformation,
  HIDDEN_CHANGED,
  HIDDEN_PICTURE_UNCUT,
  HIDDEN_STILL_LEFT,
  removeHiddenInformation,
  type HiddenOutcome,
  type PdfHiddenDeps,
} from './pdf-hidden-information';
import { PROTECT_REMOVE_HIDDEN } from './pdf-menus';
import { usePdfSignedFirst } from './usePdfSignedFirst';

/** What a removal that did not end says. */
const PROBLEMS: Readonly<Record<Exclude<HiddenOutcome, 'removed'>, string>> = {
  changed: HIDDEN_CHANGED,
  'picture-uncut': HIDDEN_PICTURE_UNCUT,
  'hidden-left': HIDDEN_STILL_LEFT,
  failed: BAKE_FAILED_COPY,
};

/** Where the tool is: searching the bake, the dialog on what was found, or the removal under way. */
export type HiddenPhase = 'finding' | 'choosing' | 'removing';

export type PdfHiddenRemoving = {
  readonly phase: HiddenPhase | null;
  /** What the search found; null until it has. */
  readonly found: HiddenFound | null;
  readonly invalidating: string | null;
  readonly editAnyway: () => void;
  readonly keepSigned: () => void;
  readonly remove: (removal: HiddenRemoval) => void;
  readonly cancel: () => void;
};

export function usePdfHiddenInformation({
  deps,
  onProblem,
}: {
  // The room, or This Browser's, and the open file, for an Editor; null where removing is not offered.
  deps: PdfHiddenDeps | null;
  onProblem: (problem: string | null) => void;
}): { actions: OfficeActions; removing: PdfHiddenRemoving } {
  const [phase, setPhase] = useState<HiddenPhase | null>(null);
  const [found, setFound] = useState<HiddenFound | null>(null);
  const close = useCallback(() => {
    setPhase(null);
    setFound(null);
  }, []);

  const find = useCallback(() => {
    if (!deps) return;
    setPhase('finding');
    onProblem(null);
    void findHiddenInformation(deps).then((read) => {
      if (!read) {
        onProblem(BAKE_FAILED_COPY);
        close();
        return;
      }
      setFound(read);
      setPhase('choosing');
    });
  }, [deps, onProblem, close]);
  const signedFirst = usePdfSignedFirst<null>(deps, find);
  const ask = signedFirst.ask;

  const actions: OfficeActions = useMemo(
    () => (deps ? { [PROTECT_REMOVE_HIDDEN]: { run: () => ask(null) } } : {}),
    [deps, ask],
  );

  return {
    actions,
    removing: {
      phase,
      found,
      invalidating: signedFirst.invalidating,
      editAnyway: signedFirst.editAnyway,
      keepSigned: signedFirst.keepSigned,
      remove: (removal) => {
        if (!deps || phase !== 'choosing') return;
        setPhase('removing');
        void removeHiddenInformation(deps, removal).then((outcome) => {
          if (outcome === 'removed') track('Pdf', 'Changed', 'HiddenInformationRemoved');
          else onProblem(PROBLEMS[outcome]);
          close();
        });
      },
      cancel: () => {
        if (phase === 'choosing') close();
      },
    },
  };
}
