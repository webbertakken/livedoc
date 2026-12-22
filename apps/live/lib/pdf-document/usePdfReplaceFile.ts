'use client';

// File > Replace file on a PDF's surface (docs/specs/035-pdf-documents/files-print-and-sync.md "Replacing"): an
// Editor's act, in the room or in This Browser. Editing's question first on a signed file; then the computer's file
// picker; the file read (pdf-replace-file.ts); LiveDoc's side kept as a previous version where it holds changes, the
// surface reopening on that bake; then the file made the stored file. The notice bar says it runs and that it is done.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { BlobKey } from '@livedoc/document';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import { chooseFiles, type ChosenFile } from './chosen-file';
import {
  holdsChanges,
  keepLiveDocSide,
  PdfReplaceFileCopy,
  readReplacement,
  storeReplacement,
  type PdfReplaceFileDeps,
  type PdfReplacementFile,
  type PdfReplaceStep,
} from './pdf-replace-file';
import { REPLACE_FILE } from './pdf-menus';
import { usePdfSignedFirst } from './usePdfSignedFirst';

/** Where Replace file is: running, with the file's name, or done. */
export type PdfReplaceFilePhase =
  | { readonly kind: 'replacing'; readonly name: string }
  | { readonly kind: 'replaced'; readonly name: string };

export type PdfFileReplacing = {
  /** Null while nothing is replaced and nothing is told. */
  readonly phase: PdfReplaceFilePhase | null;
  readonly invalidating: string | null;
  readonly editAnyway: () => void;
  readonly keepSigned: () => void;
  /** Dismiss on the notice that it is done. */
  readonly dismiss: () => void;
};

export function usePdfReplaceFile({
  deps,
  onProblem,
  choose = chooseFiles,
}: {
  // The room, or This Browser's, and the open file, for an Editor; null where replacing is not offered.
  deps: PdfReplaceFileDeps | null;
  onProblem: (problem: string | null) => void;
  /** The computer's file picker; a test hands its own. */
  choose?: (several?: boolean) => Promise<ChosenFile[]>;
}): { actions: OfficeActions; replacing: PdfFileReplacing } {
  const [phase, setPhase] = useState<PdfReplaceFilePhase | null>(null);
  // The file waiting for the surface to reopen on LiveDoc's side, kept as a previous version, by that bake's key.
  const waiting = useRef<{ file: PdfReplacementFile; on: BlobKey } | null>(null);
  // The surface's latest file, read where LiveDoc's side was kept after it had already reopened.
  const latest = useRef(deps);
  const busy = useRef(false);

  const ended = useCallback(
    (step: PdfReplaceStep<unknown>, file: PdfReplacementFile) => {
      busy.current = false;
      waiting.current = null;
      if (step.outcome === 'done') {
        track('Pdf', 'Changed', 'Replaced.File');
        setPhase({ kind: 'replaced', name: file.name });
        return;
      }
      setPhase(null);
      onProblem(
        step.outcome === 'changed' ? PdfReplaceFileCopy.changed : PdfReplaceFileCopy.failed,
      );
    },
    [onProblem],
  );

  // LiveDoc's side kept: once the surface has reopened on it, the file replaces it, on the live changes held then.
  const follow = useCallback(
    (now: PdfReplaceFileDeps | null) => {
      const held = waiting.current;
      if (!now || !held || now.storedFile !== held.on) return;
      waiting.current = null;
      void storeReplacement(now, held.file).then((step) => ended(step, held.file));
    },
    [ended],
  );
  useEffect(() => {
    latest.current = deps;
    follow(deps);
  }, [deps, follow]);

  const replace = useCallback(() => {
    if (!deps || busy.current) return;
    busy.current = true;
    void (async () => {
      const [chosen] = await choose(false);
      if (!chosen) {
        busy.current = false;
        return;
      }
      onProblem(null);
      const read = await readReplacement(chosen, deps.engine);
      if (!read.ok) {
        busy.current = false;
        onProblem(read.said);
        return;
      }
      setPhase({ kind: 'replacing', name: read.name });
      if (!holdsChanges(deps)) {
        ended(await storeReplacement(deps, read), read);
        return;
      }
      const kept = await keepLiveDocSide(deps);
      if (kept.outcome !== 'done') return ended(kept, read);
      waiting.current = { file: read, on: kept.value };
      follow(latest.current);
    })();
  }, [deps, choose, onProblem, ended, follow]);

  const signedFirst = usePdfSignedFirst<null>(deps, replace);
  const ask = signedFirst.ask;
  const actions: OfficeActions = useMemo(
    () => (deps ? { [REPLACE_FILE]: { run: () => ask(null) } } : {}),
    [deps, ask],
  );

  return {
    actions,
    replacing: {
      phase,
      invalidating: signedFirst.invalidating,
      editAnyway: signedFirst.editAnyway,
      keepSigned: signedFirst.keepSigned,
      dismiss: () => setPhase((now) => (now?.kind === 'replaced' ? null : now)),
    },
  };
}
