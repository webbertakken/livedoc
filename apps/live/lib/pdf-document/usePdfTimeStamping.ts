'use client';

// A time stamp alone (docs/specs/035-pdf-documents/signing.md "A time stamp alone", "Its dialog"): Insert > Signature >
// Time stamp, where the host names an authority and this person may sign. Add time stamp time-stamps the bake through
// the api's relay, no signer, and makes it the stored file as signing does (pdf-certificate-sign.ts); the room checks
// a Participant's as a signature. The dialog lists what it will cover, and says a refusal where it stays.
import { useCallback, useMemo, useState } from 'react';
import type { SigningCover } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import { SIGN_REFUSED_COPY, TIME_STAMP_NO_ANSWER } from './certificate-signing-copy';
import { signStoredFile, type PdfSigningDeps, type SignOutcome } from './pdf-certificate-sign';
import { SIGN_TIME_STAMP } from './pdf-menus';
import { pdfTimeStampRelay } from './pdf-time-stamp-relay';
import { useSigningCover } from './useSigningCover';

const loadSigning = () => import('@livedoc/pdf-documents/signing');

/** Add a time stamp, the dialog: open or not, adding, what it will cover, and why the last add was refused. */
export type PdfTimeStamping = {
  readonly open: boolean;
  readonly busy: boolean;
  /** The authority the host names, as the dialog says it. */
  readonly authority: string;
  readonly cover: SigningCover | null;
  readonly problem: string | null;
  readonly add: () => void;
  readonly cancel: () => void;
};

export function usePdfTimeStamping({
  deps,
  timeStampAuthority,
}: {
  // The room, or This Browser's, and the open file, where this person may sign; null where signing is not offered.
  deps: PdfSigningDeps | null;
  // The time stamp authority the host names; null where none is.
  timeStampAuthority: string | null;
}): { actions: OfficeActions; stamping: PdfTimeStamping } {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const offered = deps !== null && timeStampAuthority !== null;
  const cover = useSigningCover(deps?.doc ?? null, deps?.pages ?? 0, open);

  // Withdrawn while open (Viewing, a lower level, no authority): it closes.
  const [wasOffered, setWasOffered] = useState(offered);
  if (wasOffered !== offered) {
    setWasOffered(offered);
    if (!offered) setOpen(false);
  }

  const run = useCallback(() => {
    track('UI', 'Opened', 'PdfDocumentTimeStampDialog');
    setProblem(null);
    setOpen(true);
  }, []);

  const add = useCallback(() => {
    if (!deps || busy) return;
    setBusy(true);
    setProblem(null);
    void signStoredFile(deps, async (baked) => {
      const { timeStampDocument } = await loadSigning();
      return timeStampDocument(baked, pdfTimeStampRelay());
    })
      .catch((error: unknown): SignOutcome => {
        debugLog(
          '[pdf] sign-refused reason=failed',
          error instanceof Error ? error.name : 'unknown',
        );
        return 'failed';
      })
      .then((outcome) => {
        setBusy(false);
        if (outcome === 'signed') {
          track('Pdf', 'Added', 'TimeStamp');
          setOpen(false);
          return;
        }
        setProblem(outcome === 'no_answer' ? TIME_STAMP_NO_ANSWER : SIGN_REFUSED_COPY[outcome]);
      });
  }, [deps, busy]);

  const actions: OfficeActions = useMemo(
    () => (offered ? { [SIGN_TIME_STAMP]: { run } } : {}),
    [offered, run],
  );

  return {
    actions,
    stamping: {
      open,
      busy,
      authority: timeStampAuthority ?? '',
      cover,
      problem,
      add,
      cancel: () => {
        if (!busy) setOpen(false);
      },
    },
  };
}
