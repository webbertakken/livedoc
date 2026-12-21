'use client';

// Sign with a certificate (docs/specs/035-pdf-documents/signing.md "Certificate signatures"): first the certificate
// file and its password, then whom it names, the reason, place and contact details, this computer's time, what the
// signature will cover, Show it on a page with its Graphic, Lock the fields after signing where the file has fields,
// Certify where an Editor signs a file with no signature yet ("Certified files"),
// the trusted time stamp and its verification information where the host names an authority, and Sign. It steps
// aside while a visible signature's place is chosen. While it reads or signs nothing can be changed. Signed with no
// verification information come, it stays to say so, with Done. What it decides is usePdfCertificateSigning's.
import { useId } from 'react';
import { PDF_SIGNATURE_FIELD_MAX_CHARS, type Certification } from '@livedoc/pdf-documents';
import { OfficeDialog } from '@/components/office/OfficeDialog';
import {
  ADD_VERIFICATION_COPY,
  authorityTime,
  CERTIFY_CHOICES,
  certificateNamed,
  computerTime,
} from '@/lib/pdf-document/certificate-signing-copy';
import { CertificateGraphicChooser } from './CertificateGraphicChooser';
import { SigningCoverList } from './SigningCoverList';
import type {
  CertificateSigning,
  CertificateSigningDetails,
} from '@/lib/pdf-document/certificate-signing-dialog';

/** The files a certificate comes in, by their endings and their type. */
const ACCEPT = '.p12,.pfx,application/x-pkcs12';

export const CERTIFICATE_SIGNATURE_TITLE = 'Sign with a certificate';
export const READING_COPY = 'Reading…';
export const SIGNING_COPY = 'Signing…';

const FIELD =
  'h-field w-full min-w-0 rounded-control border border-(--office-line) bg-transparent px-2 text-body text-(--office-ink) outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus) disabled:opacity-60 pointer-coarse:h-11 pointer-coarse:text-base';

const LABEL = 'flex flex-col gap-1 text-supporting text-(--office-muted)';

const CHECK = 'flex items-center gap-2 text-body';

const CHOOSE =
  'touch-target relative inline-flex h-field shrink-0 cursor-pointer items-center rounded-control border border-(--office-line) px-3 text-body text-(--office-primary) hover:bg-(--office-hover) focus-within:ring-2 focus-within:ring-(--office-focus) pointer-coarse:h-11';

const WITHOUT =
  'touch-target inline-flex h-field w-fit shrink-0 items-center rounded-control border border-(--office-line) px-3 text-body text-(--office-primary) hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus) pointer-coarse:h-11';

/** The Certify choice's value as a certification; none for Don't certify. */
function certificationOf(value: string): Certification | null {
  const chosen = CERTIFY_CHOICES.find(([choice]) => choice === value)?.[0];
  return chosen && chosen !== 'none' ? chosen : null;
}

const DETAILS: ReadonlyArray<readonly [keyof CertificateSigningDetails, string]> = [
  ['reason', 'Reason'],
  ['place', 'Place'],
  ['contact', 'Contact details'],
];

export function CertificateSignatureDialog({ signing }: { signing: CertificateSigning }) {
  const { step, busy } = signing;
  const details = step === 'details';
  if (step === 'signed')
    return (
      <OfficeDialog
        helpArticle="pdfSigning"
        open
        onClose={signing.cancel}
        title={CERTIFICATE_SIGNATURE_TITLE}
        primary={{ label: 'Done', onPress: signing.cancel }}
      >
        <p role="status" className="text-body">
          {signing.notice}
        </p>
      </OfficeDialog>
    );
  return (
    <OfficeDialog
      open={step !== null && !signing.placing}
      onClose={signing.cancel}
      title={CERTIFICATE_SIGNATURE_TITLE}
      primary={
        details
          ? { label: busy ? SIGNING_COPY : 'Sign', onPress: signing.sign, disabled: busy }
          : {
              label: busy ? READING_COPY : 'Continue',
              onPress: signing.proceed,
              disabled: busy || signing.fileName === null,
            }
      }
      {...(details ? { secondary: { label: 'Back', onPress: signing.back, disabled: busy } } : {})}
    >
      <fieldset disabled={busy} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
        {details ? <DetailsStep signing={signing} /> : <CertificateStep signing={signing} />}
        {signing.problem ? (
          <p role="alert" className="text-body text-(--office-error)">
            {signing.problem}
          </p>
        ) : null}
        {details && signing.unanswered ? (
          <button type="button" onClick={signing.signWithout} className={WITHOUT}>
            Sign without it
          </button>
        ) : null}
      </fieldset>
    </OfficeDialog>
  );
}

function CertificateStep({ signing }: { signing: CertificateSigning }) {
  const id = useId();
  return (
    <>
      <div className="flex flex-col gap-1">
        <span id={`${id}-file`} className="text-supporting text-(--office-muted)">
          Certificate file
        </span>
        <div className="flex min-w-0 items-center gap-3">
          <label className={CHOOSE}>
            Choose file…
            <input
              type="file"
              accept={ACCEPT}
              aria-labelledby={`${id}-file`}
              className="sr-only"
              onChange={(e) => {
                signing.choose(e.target.files?.[0] ?? null);
                e.target.value = '';
              }}
            />
          </label>
          <span className="min-w-0 truncate text-body">{signing.fileName ?? 'No file chosen'}</span>
        </div>
      </div>
      <label className={LABEL}>
        Password
        <input
          type="password"
          autoComplete="off"
          value={signing.password}
          onChange={(e) => signing.setPassword(e.target.value)}
          className={FIELD}
        />
      </label>
    </>
  );
}

function DetailsStep({ signing }: { signing: CertificateSigning }) {
  return (
    <>
      {signing.certificate ? (
        <p className="text-body">{certificateNamed(signing.certificate)}</p>
      ) : null}
      {DETAILS.map(([detail, label]) => (
        <label key={detail} className={LABEL}>
          {label}
          <input
            type="text"
            value={signing.details[detail]}
            maxLength={PDF_SIGNATURE_FIELD_MAX_CHARS}
            onChange={(e) => signing.setDetail(detail, e.target.value)}
            className={FIELD}
          />
        </label>
      ))}
      {signing.timeStampAuthority ? (
        <label className={CHECK}>
          <input
            type="checkbox"
            checked={signing.timeStamp}
            onChange={(e) => signing.setTimeStamp(e.target.checked)}
            className="size-icon-row accent-(--office-primary)"
          />
          Add a trusted time stamp from {signing.timeStampAuthority}
        </label>
      ) : null}
      {signing.timeStampAuthority && signing.timeStamp ? (
        <label className={CHECK}>
          <input
            type="checkbox"
            checked={signing.verification}
            onChange={(e) => signing.setVerification(e.target.checked)}
            className="size-icon-row accent-(--office-primary)"
          />
          {ADD_VERIFICATION_COPY}
        </label>
      ) : null}
      {signing.timeStampAuthority && signing.timeStamp ? (
        <p className="text-supporting text-(--office-muted)">
          {authorityTime(signing.timeStampAuthority)}
        </p>
      ) : signing.now ? (
        <p className="text-supporting text-(--office-muted)">{computerTime(signing.now)}</p>
      ) : null}
      {signing.cover ? <SigningCoverList cover={signing.cover} /> : null}
      <label className={CHECK}>
        <input
          type="checkbox"
          checked={signing.visible}
          onChange={(e) => signing.setVisible(e.target.checked)}
          className="size-icon-row accent-(--office-primary)"
        />
        Show it on a page
      </label>
      {signing.visible ? <CertificateGraphicChooser graphic={signing.graphic} /> : null}
      {signing.lockable ? (
        <label className={CHECK}>
          <input
            type="checkbox"
            checked={signing.lock}
            onChange={(e) => signing.setLock(e.target.checked)}
            className="size-icon-row accent-(--office-primary)"
          />
          Lock the fields after signing
        </label>
      ) : null}
      {signing.certifiable ? (
        <label className={LABEL}>
          Certify
          <select
            value={signing.certify ?? 'none'}
            onChange={(e) => signing.setCertify(certificationOf(e.target.value))}
            className={FIELD}
          >
            {CERTIFY_CHOICES.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      ) : null}
    </>
  );
}
