'use client';

// Tools > Redact > Apply redactions on a PDF's surface (docs/specs/035-pdf-documents/redaction-and-protection.md
// "Applying"): an Editor's act. The item checks the redactions on the bake (Editing's question first on a signed file)
// and opens the dialog on what applying will do; Make a redacted copy opens the copy made, Redact this PDF replaces the
// stored file; a failure or refusal is said and closes. Cancel changes nothing, never while checking or applying.
import { useCallback, useMemo, useState } from 'react';
import { assignAppLocation } from '@/lib/app-location';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import { REDACT_APPLY } from './pdf-menus';
import {
  applyRedactionsAs,
  checkRedactions,
  type PdfRedactDeps,
  type RedactionsChecked,
  type RedactWay,
} from './pdf-redactions-apply';
import { usePdfSignedFirst } from './usePdfSignedFirst';

/** Where the tool is: checking the redactions, the dialog on what applying does, or applying. */
export type RedactPhase = 'checking' | 'choosing' | 'applying';

export type PdfRedactionsApplying = {
  readonly phase: RedactPhase | null;
  /** What applying will do; null until checked. */
  readonly checked: Extract<RedactionsChecked, { ok: true }> | null;
  /** The way being applied, while applying. */
  readonly way: RedactWay | null;
  readonly documentName: string;
  readonly invalidating: string | null;
  readonly editAnyway: () => void;
  readonly keepSigned: () => void;
  readonly apply: (way: RedactWay, alsoHidden: boolean) => void;
  readonly cancel: () => void;
};

const openDocument = (documentId: string) => assignAppLocation(`/document/${documentId}`);

export function usePdfRedactionsApply({
  deps,
  onProblem,
  open = openDocument,
}: {
  // The room, or This Browser's, the open file and where a copy is filed, for an Editor; null where not offered.
  deps: PdfRedactDeps | null;
  onProblem: (problem: string | null) => void;
  // Opens the redacted copy made.
  open?: (documentId: string) => void;
}): { actions: OfficeActions; applying: PdfRedactionsApplying } {
  const [phase, setPhase] = useState<RedactPhase | null>(null);
  const [checked, setChecked] = useState<PdfRedactionsApplying['checked']>(null);
  const [way, setWay] = useState<RedactWay | null>(null);
  const close = useCallback(() => {
    setPhase(null);
    setChecked(null);
    setWay(null);
  }, []);

  const check = useCallback(() => {
    if (!deps) return;
    setPhase('checking');
    onProblem(null);
    void checkRedactions(deps).then((read) => {
      if (!read.ok) {
        onProblem(read.problem);
        close();
        return;
      }
      setChecked(read);
      setPhase('choosing');
    });
  }, [deps, onProblem, close]);
  const signedFirst = usePdfSignedFirst<null>(deps, check);
  const ask = signedFirst.ask;

  const actions: OfficeActions = useMemo(
    () => (deps ? { [REDACT_APPLY]: { run: () => ask(null) } } : {}),
    [deps, ask],
  );

  return {
    actions,
    applying: {
      phase,
      checked,
      way,
      documentName: deps?.documentName ?? '',
      invalidating: signedFirst.invalidating,
      editAnyway: signedFirst.editAnyway,
      keepSigned: signedFirst.keepSigned,
      apply: (chosen, alsoHidden) => {
        if (!deps || phase !== 'choosing') return;
        setPhase('applying');
        setWay(chosen);
        void applyRedactionsAs(deps, chosen, alsoHidden).then((done) => {
          close();
          if (done.outcome === 'refused') return onProblem(done.problem);
          track('Pdf', 'Changed', 'RedactionsApplied');
          if (done.outcome === 'copied') open(done.documentId);
        });
      },
      cancel: () => {
        if (phase === 'choosing') close();
      },
    },
  };
}
