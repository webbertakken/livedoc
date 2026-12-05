'use client';

// Insert > Signature > Certificate signature (docs/specs/035-pdf-documents/signing.md "Certificate signatures"): the
// dialog's two steps. First a certificate file and its password, read here by the page's own code (the signing code
// loaded only now, so the main bundle never carries it); then whom it names, the reason, place and contact details,
// and Sign, which signs the bake and makes it the stored file (pdf-certificate-sign.ts). Shown on a page (ticked at
// first), Sign first asks where: the dialog steps aside while the place is chosen, and signs once it is; Escape lets
// the place go. Lock after signing is offered where the file has fields. The details step lists what the signature will
// cover, kept current, and a visible one may carry a graphic (useCertificateGraphic). The file, its password and its
// key are held in memory alone, never stored, logged or sent, and dropped when the dialog closes. Where the host names a
// time stamp authority, the signature carries its time stamp (B-T), ticked at first; an authority that does not answer
// leaves the choice to sign again or Sign without it, at the place already chosen. With the time stamp, Add
// verification information (unticked at first) asks the revocation relay too (B-LT); where no issuer answers, the
// dialog stays to say so, the key already dropped.
import { useCallback, useMemo, useState } from 'react';
import {
  PDF_CERTIFICATE_FILE_MAX_BYTES,
  PdfCertifiedChanges,
  type Certification,
  type SignerCertificate,
} from '@livedoc/pdf-documents';
import type {
  CertificateRead,
  CertificateRefused,
  SignaturePlace,
  SignedLevel,
} from '@livedoc/pdf-documents/signing';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import {
  appearanceLines,
  certificateRefusalCopy,
  SIGN_REFUSED_COPY,
  VERIFICATION_MISSING_SIGNED,
} from './certificate-signing-copy';
import { signStoredFile, type PdfSigningDeps, type SignOutcome } from './pdf-certificate-sign';
import { SIGN_CERTIFICATE_SIGNATURE } from './pdf-menus';
import { pdfRevocationRelay, pdfTimeStampRelay } from './pdf-time-stamp-relay';
import { useCertificateGraphic, type KeptGraphics } from './useCertificateGraphic';
import { useSigningCover } from './useSigningCover';
import type {
  CertificateSigning,
  CertificateSigningDetails,
  CertificateSigningStep,
  PlaceWay,
} from './certificate-signing-dialog';

const loadSigning = () => import('@livedoc/pdf-documents/signing');
const loadFaceFiles = () => import('@livedoc/pdf-documents/mark-face-files');

type Signer = Extract<CertificateRead, { ok: true }>['signer'];

/** A certification as telemetry names it (signing.md "Telemetry and observability"). */
const CERTIFIED: Readonly<Record<Certification, string>> = {
  'no-changes': 'NoChanges',
  fields: 'FillAndSign',
  'fields-and-marks': 'FillSignAndMark',
};

const NO_DETAILS: CertificateSigningDetails = { reason: '', place: '', contact: '' };

const refusedFile = (refused: CertificateRefused): string => {
  debugLog(`[pdf] sign-refused reason=${refused.reason}`);
  return certificateRefusalCopy(refused);
};

export function usePdfCertificateSigning({
  deps,
  lockable = false,
  kept = null,
  timeStampAuthority = null,
}: {
  // The room, or This Browser's, and the open file, where this person may sign; null where signing is not offered.
  deps: PdfSigningDeps | null;
  // Whether the file has fields, so Lock after signing is offered.
  lockable?: boolean;
  // The person's kept signatures, offered as a graphic; null where none may be.
  kept?: KeptGraphics | null;
  // The time stamp authority the host names; null where none is.
  timeStampAuthority?: string | null;
}): { actions: OfficeActions; signing: CertificateSigning } {
  const [step, setStep] = useState<CertificateSigningStep | null>(null);
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [password, setPassword] = useState('');
  const [certificate, setCertificate] = useState<SignerCertificate | null>(null);
  const [details, setDetails] = useState<CertificateSigningDetails>(NO_DETAILS);
  const [now, setNow] = useState<Date | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [visible, setVisible] = useState(true);
  const [lock, setLock] = useState(false);
  const [certify, setCertify] = useState<Certification | null>(null);
  const [placing, setPlacing] = useState(false);
  const [timeStamp, setTimeStamp] = useState(true);
  const [verification, setVerification] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  // Where a signing the authority did not answer was to show: kept for Sign again and Sign without it.
  const [unanswered, setUnanswered] = useState<{ place: SignaturePlace | null } | null>(null);
  // The key, held where nothing draws or logs it.
  const [signer, setSigner] = useState<Signer | null>(null);
  const { graphic, resolve: resolveGraphic, reset: resetGraphic } = useCertificateGraphic(kept);
  // signing.md "Certified files": an Editor certifies a file that carries no signature yet, read as the dialog opens:
  // what the live document holds is no state a render could follow.
  const [certifiable, setCertifiable] = useState(false);
  const certifying = certifiable ? certify : null;
  const cover = useSigningCover(deps?.doc ?? null, deps?.pages ?? 0, step === 'details');

  const drop = useCallback(() => {
    setSigner(null);
    setFile(null);
    setPassword('');
    setCertificate(null);
    setNow(null);
    setProblem(null);
    setPlacing(false);
    setUnanswered(null);
  }, []);

  const close = useCallback(() => {
    drop();
    setDetails(NO_DETAILS);
    setVisible(true);
    setLock(false);
    setCertify(null);
    setTimeStamp(true);
    setVerification(false);
    setNotice(null);
    resetGraphic();
    setStep(null);
  }, [drop, resetGraphic]);

  // Signing withdrawn while the dialog is open (Viewing, a lower level): it closes, and drops what it holds.
  const offered = deps !== null;
  const [wasOffered, setWasOffered] = useState(offered);
  if (wasOffered !== offered) {
    setWasOffered(offered);
    if (!offered) close();
  }

  const open = useCallback(() => {
    // signing.md "Certified files": a file certified for no changes takes no signature; the surface says why.
    if (deps && PdfCertifiedChanges.held(deps.doc) === 'no-changes') {
      debugLog('[pdf] sign-refused reason=certified');
      PdfCertifiedChanges.refused(deps.doc);
      return;
    }
    track('UI', 'Opened', 'PdfDocumentCertificateSignatureDialog');
    close();
    setCertifiable(deps !== null && !deps.participant && PdfCertifiedChanges.certifiable(deps.doc));
    setStep('certificate');
  }, [deps, close]);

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

  const signAt = useCallback(
    (place: SignaturePlace | null, stamping: boolean) => {
      const held = signer;
      if (!deps || !held || !certificate || busy) return;
      setBusy(true);
      setProblem(null);
      setUnanswered(null);
      const stamped = stamping && timeStampAuthority !== null && timeStamp;
      const verifying = stamped && verification;
      let level: SignedLevel | null = null;
      const at = new Date();
      const lines = appearanceLines(certificate, details, at);
      void (async () => {
        // A kept signature's picture is read before anything is baked: one that cannot be read fails the signing.
        const shown = place ? await resolveGraphic() : null;
        return signStoredFile(deps, async (baked) => {
          const [{ signWithCertificate }, { fetchMarkFace }] = await Promise.all([
            loadSigning(),
            loadFaceFiles(),
          ]);
          const signed = await signWithCertificate(baked, held, {
            ...details,
            now: at,
            ...(place ? { visible: { place, lines, ...(shown ? { graphic: shown } : {}) } } : {}),
            ...(lockable && lock ? { lock: true } : {}),
            ...(certifying ? { certify: certifying } : {}),
            ...(stamped ? { timeStamp: pdfTimeStampRelay() } : {}),
            ...(verifying ? { verification: pdfRevocationRelay() } : {}),
            faces: fetchMarkFace,
          });
          if (signed.ok) level = signed.level;
          return signed;
        });
      })()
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
            if (outcome === 'no_answer') setUnanswered({ place });
            return;
          }
          const signedAt = level ?? (stamped ? 'B-T' : 'B-B');
          track(
            'Pdf',
            'Added',
            signedAt === 'B-LT'
              ? 'CertificateSignature.BLT'
              : signedAt === 'B-T'
                ? 'CertificateSignature.BT'
                : 'CertificateSignature.BB',
          );
          if (certifying) track('Pdf', 'Added', `Certification.${CERTIFIED[certifying]}`);
          if (verifying && signedAt !== 'B-LT') {
            // Signed, with no verification information: the dialog stays to say so, holding nothing.
            drop();
            setNotice(VERIFICATION_MISSING_SIGNED);
            setStep('signed');
            return;
          }
          close();
        });
    },
    [
      deps,
      signer,
      certificate,
      busy,
      details,
      lockable,
      lock,
      certifying,
      close,
      resolveGraphic,
      timeStampAuthority,
      timeStamp,
      verification,
      drop,
    ],
  );

  const sign = useCallback(() => {
    if (!deps || !signer || busy) return;
    // Signed again after the authority did not answer: at the place already chosen, asking it again.
    if (unanswered) return signAt(unanswered.place, true);
    if (!visible) return signAt(null, true);
    setProblem(null);
    setPlacing(true);
  }, [deps, signer, busy, visible, signAt, unanswered]);

  const choosePlace = useCallback(
    (place: SignaturePlace, way: PlaceWay) => {
      if (!placing) return;
      debugLog(`[pdf] sign-place-chosen way=${way}`);
      setPlacing(false);
      signAt(place, true);
    },
    [placing, signAt],
  );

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
      visible,
      lock,
      lockable,
      certify: certifying,
      certifiable,
      setCertify: (value) => {
        if (!busy) setCertify(value);
      },
      timeStampAuthority,
      timeStamp,
      setTimeStamp: (value) => {
        if (busy) return;
        setTimeStamp(value);
        setUnanswered(null);
      },
      verification,
      setVerification: (value) => {
        if (!busy) setVerification(value);
      },
      notice,
      unanswered: unanswered !== null,
      signWithout: () => {
        if (unanswered) signAt(unanswered.place, false);
      },
      placing,
      cover,
      graphic,
      setVisible: (value) => {
        if (busy) return;
        setVisible(value);
        setUnanswered(null);
      },
      setLock: (value) => {
        if (!busy) setLock(value);
      },
      choosePlace,
      letPlaceGo: () => {
        if (!placing) return;
        debugLog('[pdf] sign-place-let-go');
        setPlacing(false);
      },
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
