'use client';

// Tools > Protect on a PDF's surface (docs/specs/035-pdf-documents/redaction-and-protection.md "Protection"): an
// Editor's act. Set passwords and permissions reads the file's protection and opens the dialog on it (Change on a
// protected file); Remove protection asks first. Where this person opened the file without the password that may
// change it, the permissions password's dialog comes first. On a signed file, Editing's question before any of it.
import { useCallback, useMemo, useState } from 'react';
import type { PdfProtectionRead, ProtectionSettings } from '@livedoc/pdf-documents';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { BAKE_FAILED_COPY } from './download-pdf';
import { PROTECT_REMOVE_PROTECTION, PROTECT_SET_PASSWORDS } from './pdf-menus';
import {
  PROTECT_CHANGED,
  PROTECT_OWNER,
  protectStoredFile,
  REMOVE_PROTECTION_COPY,
  type PdfProtectDeps,
  type ProtectOutcome,
} from './pdf-protect';
import { usePdfSignedFirst } from './usePdfSignedFirst';

/** What the tool was asked for. */
export type ProtectIntent = 'set' | 'remove';

/**
 * Where the tool is: reading the file's protection, asking the permissions password first, the dialog, Remove's
 * question, or the rewrite under way.
 */
export type ProtectPhase = 'reading' | 'permissions' | 'setting' | 'removing' | 'protecting';

export type PdfProtecting = {
  /** Where the tool is; null when nothing is open. */
  readonly phase: ProtectPhase | null;
  /** What the tool was asked for: the dialog, or Remove's question. */
  readonly intent: ProtectIntent;
  /** The file's protection as last read; null until read. */
  readonly read: PdfProtectionRead | null;
  readonly invalidating: string | null;
  readonly editAnyway: () => void;
  readonly keepSigned: () => void;
  /** The permissions password lifted the limits: on to the tool asked for. */
  readonly lifted: () => void;
  readonly protect: (settings: ProtectionSettings) => void;
  readonly remove: () => void;
  /** Cancel or close: nothing changes; not while the rewrite is under way. */
  readonly cancel: () => void;
};

const PROBLEM_OF: Readonly<Record<Exclude<ProtectOutcome, 'stored'>, string>> = {
  owner: PROTECT_OWNER,
  changed: PROTECT_CHANGED,
  failed: BAKE_FAILED_COPY,
};

export function usePdfProtect({
  deps,
  isProtected,
  onProblem,
}: {
  // The room, or This Browser's, and the open file, for an Editor; null where protecting is not offered.
  deps: PdfProtectDeps | null;
  // Whether the open file is protected: Remove protection is dimmed where it is not.
  isProtected: boolean;
  onProblem: (problem: string | null) => void;
}): { actions: OfficeActions; protecting: PdfProtecting } {
  const [phase, setPhase] = useState<ProtectPhase | null>(null);
  const [intent, setIntent] = useState<ProtectIntent>('set');
  const [read, setRead] = useState<PdfProtectionRead | null>(null);

  const close = useCallback(() => {
    setPhase(null);
    setRead(null);
  }, []);

  // Reads the file's protection, then opens what `asked` needs: the permissions password first where it must.
  const begin = useCallback(
    (asked: ProtectIntent) => {
      if (!deps) return;
      setIntent(asked);
      setPhase('reading');
      onProblem(null);
      void deps.engine.protection().then((found) => {
        if (!found) {
          debugLog('[pdf] protection-failed why=unread');
          onProblem(BAKE_FAILED_COPY);
          close();
          return;
        }
        setRead(found);
        if (found.protected && !found.mayChange) setPhase('permissions');
        else setPhase(asked === 'set' ? 'setting' : 'removing');
      });
    },
    [deps, onProblem, close],
  );
  const signedFirst = usePdfSignedFirst<ProtectIntent>(deps, begin);
  const ask = signedFirst.ask;

  const run = useCallback(
    (settings: ProtectionSettings, was: PdfProtectionRead) => {
      if (!deps) return;
      setPhase('protecting');
      void protectStoredFile(deps, settings).then((outcome) => {
        if (outcome !== 'stored') onProblem(PROBLEM_OF[outcome]);
        else if (settings.open === null && settings.permissions === null)
          track('Pdf', 'Changed', 'Protection.Removed');
        else if (was.protected) track('Pdf', 'Changed', 'Protection.Changed');
        else track('Pdf', 'Changed', 'Protection.Set');
        close();
      });
    },
    [deps, onProblem, close],
  );

  const actions: OfficeActions = useMemo(
    () =>
      deps
        ? {
            [PROTECT_SET_PASSWORDS]: { run: () => ask('set') },
            [PROTECT_REMOVE_PROTECTION]: {
              run: () => ask('remove'),
              disabled: !isProtected,
              ...(isProtected ? {} : { note: REMOVE_PROTECTION_COPY.notProtected }),
            },
          }
        : {},
    [deps, ask, isProtected],
  );

  return {
    actions,
    protecting: {
      phase,
      intent,
      read,
      invalidating: signedFirst.invalidating,
      editAnyway: signedFirst.editAnyway,
      keepSigned: signedFirst.keepSigned,
      lifted: () => {
        if (phase === 'permissions') begin(intent);
      },
      protect: (settings) => {
        if (phase === 'setting' && read) run(settings, read);
      },
      remove: () => {
        if (phase !== 'removing' || !read) return;
        run(
          {
            open: null,
            permissions: null,
            choices: { printing: 'allowed', changes: 'any', copying: true },
            encrypts: 'everything',
          },
          read,
        );
      },
      cancel: () => {
        if (phase !== 'protecting' && phase !== 'reading') close();
      },
    },
  };
}
