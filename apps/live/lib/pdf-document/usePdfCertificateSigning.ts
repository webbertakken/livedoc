'use client';

// Insert > Signature > Certificate signature (docs/specs/035-pdf-documents/signing.md "Certificate signatures"): the
// dialog's two steps. First a certificate file and its password, read here by the page's own code (the signing code
// loaded only now, so the main bundle never carries it); then whom it names, the reason, place and contact details,
// and Sign, which signs the bake and makes it the stored file (pdf-certificate-sign.ts). The file, its password and
// its key are held in memory alone, never stored, logged or sent, and dropped when the dialog closes.
import { useCallback, useMemo, useState } from 'react';
import { PDF_CERTIFICATE_FILE_MAX_BYTES, type SignerCertificate } from '@livedoc/pdf-documents';
import type { CertificateRead, CertificateRefused } from '@livedoc/pdf-documents/signing';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import { certificateRefusalCopy, SIGN_REFUSED_COPY } from './certificate-signing-copy';
import { signStoredFile, type PdfSigningDeps, type SignOutcome } from './pdf-certificate-sign';
import { SIGN_CERTIFICATE_SIGNATURE } from './pdf-menus';

const loadSigning = () => import('@livedoc/pdf-documents/signing');

type Signer = Extract<CertificateRead, { ok: true }>['signer'];

/** The dialog's steps: the certificate file and its password, then what the signature says. */
export type CertificateSigningStep = 'certificate' | 'details';

/** What a signature says besides its signer, as typed. */
export type CertificateSigningDetails = {
  readonly reason: string;
  readonly place: string;
  readonly contact: string;
};

const NO_DETAILS: CertificateSigningDetails = { reason: '', place: '', contact: '' };

export type CertificateSigning = {
  /** The step shown; null while the dialog is closed. */
  readonly step: CertificateSigningStep | null;
  /** Whether the file is being read or the PDF signed: nothing can be changed meanwhile. */
  readonly busy: boolean;
  readonly fileName: string | null;
  readonly password: string;
  /** Whom the certificate read names, on the details step. */
  readonly certificate: SignerCertificate | null;
  readonly details: CertificateSigningDetails;
  /** This computer's time, as the details step says it. */
  readonly now: Date | null;
  /** Why the last step was refused, in words. */
  readonly problem: string | null;
  readonly choose: (file: File | null) => void;
  readonly setPassword: (password: string) => void;
  readonly setDetail: (detail: keyof CertificateSigningDetails, value: string) => void;
  /** Continue: reads the file with its password, then empties the password. */
  readonly proceed: () => void;
  readonly sign: () => void;
  /** Back: to choose another file, the certificate read dropped. */
  readonly back: () => void;
  readonly cancel: () => void;
};

const refusedFile = (refused: CertificateRefused): string => {
  debugLog(`[pdf] sign-refused reason=${refused.reason}`);
  return certificateRefusalCopy(refused);
};

export function usePdfCertificateSigning({
  deps,
}: {
  // The room, or This Browser's, and the open file, where this person may sign; null where signing is not offered.
  deps: PdfSigningDeps | null;
}): { actions: OfficeActions; signing: CertificateSigning } {
  const [step, setStep] = useState<CertificateSigningStep | null>(null);
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState('');
  const [certificate, setCertificate] = useState<SignerCertificate | null>(null);
  const [details, setDetails] = useState<CertificateSigningDetails>(NO_DETAILS);
  const [now, setNow] = useState<Date | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // The key, held where nothing draws or logs it.
  const [signer, setSigner] = useState<Signer | null>(null);

  const drop = useCallback(() => {
    setSigner(null);
    setFile(null);
    setPassword('');
    setCertificate(null);
    setNow(null);
    setProblem(null);
  }, []);

  const close = useCallback(() => {
    drop();
    setDetails(NO_DETAILS);
    setStep(null);
  }, [drop]);

  // Signing withdrawn while the dialog is open (Viewing, a lower level): it closes, and drops what it holds.
  const offered = deps !== null;
  const [wasOffered, setWasOffered] = useState(offered);
  if (wasOffered !== offered) {
    setWasOffered(offered);
    if (!offered) close();
  }

  const open = useCallback(() => {
    track('UI', 'Opened', 'PdfDocumentCertificateSignatureDialog');
    close();
    setStep('certificate');
  }, [close]);

  const proceed = useCallback(() => {
    if (!file || busy) return;
    if (file.size > PDF_CERTIFICATE_FILE_MAX_BYTES) {
      setProblem(refusedFile({ ok: false, reason: 'not_a_certificate_file' }));
      return;
    }
    setBusy(true);
    setProblem(null);
    const given = password;
    setPassword('');
    void (async () => {
      const { readCertificateFile } = await loadSigning();
      const read = await readCertificateFile(
        new Uint8Array(await file.arrayBuffer()),
        given,
        new Date(),
      );
      if (!read.ok) {
        setProblem(refusedFile(read));
        return;
      }
      setSigner(() => read.signer);
      setCertificate(read.certificate);
      setNow(new Date());
      setStep('details');
    })()
      .catch((error: unknown) => {
        debugLog(
          '[pdf] sign-refused reason=failed',
          error instanceof Error ? error.name : 'unknown',
        );
        setProblem(SIGN_REFUSED_COPY.failed);
      })
      .finally(() => setBusy(false));
  }, [file, busy, password]);

  const sign = useCallback(() => {
    const held = signer;
    if (!deps || !held || busy) return;
    setBusy(true);
    setProblem(null);
    const at = new Date();
    void signStoredFile(deps, async (baked) => {
      const { signWithCertificate } = await loadSigning();
      return signWithCertificate(baked, held, { ...details, now: at });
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
        if (outcome !== 'signed') {
          setProblem(SIGN_REFUSED_COPY[outcome]);
          return;
        }
        track('Pdf', 'Added', 'CertificateSignature.BB');
        close();
      });
  }, [deps, signer, busy, details, close]);

  const actions: OfficeActions = useMemo(
    () => (offered ? { [SIGN_CERTIFICATE_SIGNATURE]: { run: open } } : {}),
    [offered, open],
  );

  return {
    actions,
    signing: {
      step,
      busy,
      fileName: file?.name ?? null,
      password,
      certificate,
      details,
      now,
      problem,
      choose: (chosen) => {
        if (busy) return;
        setFile(chosen);
        setProblem(null);
      },
      setPassword: (value) => {
        if (!busy) setPassword(value);
      },
      setDetail: (detail, value) => {
        if (!busy) setDetails((was) => ({ ...was, [detail]: value }));
      },
      proceed,
      sign,
      back: () => {
        if (busy) return;
        drop();
        setStep('certificate');
      },
      cancel: () => {
        if (!busy) close();
      },
    },
  };
}
