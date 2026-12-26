'use client';

// The left panel's signatures (docs/specs/035-pdf-documents/signing.md "The signatures panel"): each certificate
// signature as a row of words, in order: intact, changed or can't be checked, whom the certificate names, what it
// covers, when, the reason, what a certification allows and what LiveDoc has not checked; Details discloses the
// certificate and Download certificate; View signed version opens the file as it stood. Read-only for every role, but
// for a row's Add verification information, an Editor's and a Participant's where the host names an authority
// (signing.md "Its button").
import { useEffect, useId, useRef, useState } from 'react';
import {
  lucideCircleCheck,
  lucideCircleHelp,
  lucideDownload,
  lucideHistory,
  lucideTriangleAlert,
} from '@livedoc/icons/lucide';
import type { IconPrim } from '@livedoc/icons';
import {
  PDF_MAX_LATER_CHANGES_READ,
  type FileSignature,
  type PdfEngine,
} from '@livedoc/pdf-documents';
import { Glyph, Prims } from '@livedoc/ui';
import { OFFICE_PANEL_START } from '@/components/office/OfficePanel';
import { debugLog } from '@/lib/debug-log';
import { downloadBlob } from '@/lib/download-blob';
import {
  laterChangeLines,
  PDF_SIGNATURES_COPY,
  signatureCertificateName,
  signatureRow,
  type SignatureRowWords,
} from '@/lib/pdf-document/pdf-signatures';
import type { LaterChangesRead, PdfSignatures } from '@/lib/pdf-document/usePdfSignatures';
import type { PdfVerificationAdding } from '@/lib/pdf-document/usePdfVerificationAdding';

const GLYPHS: Readonly<Record<SignatureRowWords['glyph'], readonly IconPrim[]>> = {
  intact: lucideCircleCheck,
  changed: lucideTriangleAlert,
  unchecked: lucideCircleHelp,
  'not-yet': lucideCircleHelp,
  'changed-since': lucideHistory,
};

const BUTTON =
  'touch-target relative inline-flex h-row items-center gap-2 self-start rounded-full border border-(--office-line) px-3 text-body text-(--office-primary) outline-none hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus)';

const DISCLOSE =
  'touch-target relative self-start rounded-control px-1 text-supporting text-(--office-primary) underline outline-none hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus)';

function SignatureRow({
  signature,
  at,
  onOpen,
  onDownload,
  verification,
  onViewVersion,
  onCompareVersion,
  changes,
  onReadChanges,
  start,
}: {
  signature: FileSignature;
  at: number;
  /** The row the panel's focus starts at: the one a visible signature's button opened. */
  start: boolean;
  /** What changed after it, once read; none while reading or not yet asked. */
  changes: LaterChangesRead | undefined;
  /** Reads what changed after it; asked again, nothing. */
  onReadChanges: (at: number) => void;
  /** View signed version, where the surface shows one. */
  onViewVersion: ((signature: FileSignature) => void) | null;
  /** Compare with now, where the surface offers it. */
  onCompareVersion: ((signature: FileSignature) => void) | null;
  /** Add verification information, where offered. */
  verification: PdfVerificationAdding | null;
  /** Details opened: a row not yet checked is checked. */
  onOpen: (at: number) => void;
  onDownload: (at: number, signature: FileSignature) => void;
}) {
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  const row = signatureRow(signature, {}, changes?.phase === 'read' ? changes.changes : null);
  return (
    <li
      aria-label={row.label}
      data-pdf-signature={at}
      tabIndex={-1}
      {...(start ? { [OFFICE_PANEL_START]: '' } : {})}
      data-pdf-signature-check={signature.check}
      className="flex flex-col gap-1 rounded-control px-2 py-2 outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus)"
    >
      <span className="flex items-start gap-2 text-body font-medium">
        <span aria-hidden="true" className="mt-0.5 flex shrink-0 text-(--office-icon)">
          <Glyph size={16} units={24}>
            <Prims prims={GLYPHS[row.glyph]} />
          </Glyph>
        </span>
        {row.state}
      </span>
      <span className="text-body break-words">{row.signer}</span>
      {row.covers ? <span className="text-supporting">{row.covers}</span> : null}
      {signature.covers === 'earlier-state' ? (
        <LaterChangesLines changes={changes} asked={at < PDF_MAX_LATER_CHANGES_READ || open} />
      ) : null}
      {row.when ? <span className="text-supporting text-(--office-muted)">{row.when}</span> : null}
      {row.reason ? <span className="text-supporting break-words">{row.reason}</span> : null}
      {row.certifies ? <span className="text-supporting">{row.certifies}</span> : null}
      <span className="text-supporting text-(--office-muted)">
        {PDF_SIGNATURES_COPY.notChecked}
      </span>
      <VerificationButton signature={signature} verification={verification} />
      {onViewVersion && signature.covers !== 'unknown' ? (
        <button type="button" className={BUTTON} onClick={() => onViewVersion(signature)}>
          {PDF_SIGNATURES_COPY.viewVersion}
        </button>
      ) : null}
      {onCompareVersion && signature.covers !== 'unknown' ? (
        <button type="button" className={BUTTON} onClick={() => onCompareVersion(signature)}>
          {PDF_SIGNATURES_COPY.compareWithNow}
        </button>
      ) : null}
      <button
        type="button"
        aria-expanded={open}
        aria-controls={detailsId}
        className={DISCLOSE}
        onClick={() => {
          if (!open && signature.check === 'not-yet') onOpen(at);
          if (!open && signature.covers === 'earlier-state') onReadChanges(at);
          setOpen(!open);
        }}
      >
        {PDF_SIGNATURES_COPY.details}
      </button>
      <div id={detailsId} hidden={!open} className="flex flex-col gap-1 pl-1">
        {row.details ? (
          <>
            <span className="text-supporting break-words">{row.details.issuer}</span>
            <span className="text-supporting">{row.details.valid}</span>
            <span className="text-supporting break-all">{row.details.serial}</span>
            <button type="button" className={BUTTON} onClick={() => onDownload(at, signature)}>
              <span aria-hidden="true" className="flex">
                <Glyph size={14} units={24}>
                  <Prims prims={lucideDownload} />
                </Glyph>
              </span>
              {PDF_SIGNATURES_COPY.download}
            </button>
          </>
        ) : (
          <span className="text-supporting text-(--office-muted)">
            {PDF_SIGNATURES_COPY.noSigner}
          </span>
        )}
      </div>
    </li>
  );
}

/** What changed after a signature, a line each; or that it is being read, could not be, or waits for Details. */
function LaterChangesLines({
  changes,
  asked,
}: {
  changes: LaterChangesRead | undefined;
  asked: boolean;
}) {
  const quiet = 'pl-3 text-supporting text-(--office-muted)';
  if (changes?.phase === 'failed')
    return <span className={quiet}>{PDF_SIGNATURES_COPY.changesFailed}</span>;
  if (changes?.phase === 'read')
    return changes.changes ? (
      <ul
        aria-label={PDF_SIGNATURES_COPY.changes}
        className="flex list-disc flex-col pl-6 text-supporting"
      >
        {laterChangeLines(changes.changes).map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    ) : null;
  return asked ? (
    <span role="status" className={quiet}>
      {PDF_SIGNATURES_COPY.changesReading}
    </span>
  ) : (
    <span className={quiet}>{PDF_SIGNATURES_COPY.changesLater}</span>
  );
}

/** A row's Add verification information, "Adding…" meanwhile, and its refusal under it. */
function VerificationButton({
  signature,
  verification,
}: {
  signature: FileSignature;
  verification: PdfVerificationAdding | null;
}) {
  if (!verification) return null;
  const refused =
    verification.problem && verification.problem.signedBytes === signature.signedBytes
      ? verification.problem.text
      : null;
  const offered = verification.offers(signature);
  if (!offered && !refused) return null;
  const adding = verification.adding !== null && verification.adding === signature.signedBytes;
  return (
    <>
      {offered ? (
        <button
          type="button"
          className={BUTTON}
          disabled={verification.adding !== null}
          onClick={() => verification.add(signature)}
        >
          {adding ? PDF_SIGNATURES_COPY.addingVerification : PDF_SIGNATURES_COPY.addVerification}
        </button>
      ) : null}
      {refused ? (
        <span role="alert" className="text-supporting text-(--office-error)">
          {refused}
        </span>
      ) : null}
    </>
  );
}

export function PdfSignaturesPanel({
  signatures,
  engine,
  verificationAdding = null,
  onViewVersion = null,
  onCompareVersion = null,
}: {
  signatures: PdfSignatures;
  engine: Pick<PdfEngine, 'signatureCertificate'>;
  /** View signed version (signing.md "The signatures panel"); null where it is not offered. */
  onViewVersion?: ((signature: FileSignature) => void) | null;
  /** Compare with now (document-tools.md "Comparing"); null where it is not offered. */
  onCompareVersion?: ((signature: FileSignature) => void) | null;
  /** A row's Add verification information; null where it is not offered. */
  verificationAdding?: PdfVerificationAdding | null;
}) {
  const { read, readChanges, focused } = signatures;
  // signing.md "The page button": the row a visible signature's button opened takes focus.
  const list = useRef<HTMLUListElement | null>(null);
  useEffect(() => {
    if (focused)
      list.current?.querySelector<HTMLElement>(`[data-pdf-signature="${focused.at}"]`)?.focus();
  }, [focused]);
  // signing.md "The signatures panel": what changed after each of the first rows, read as the panel shows them.
  const listed = read.phase === 'ready' ? read.signatures : null;
  useEffect(() => {
    listed?.forEach((signature, at) => {
      if (at < PDF_MAX_LATER_CHANGES_READ && signature.covers === 'earlier-state') readChanges(at);
    });
  }, [listed, readChanges]);
  if (read.phase === 'reading')
    return (
      <p role="status" className="px-2 py-2 text-body text-(--office-muted)">
        {PDF_SIGNATURES_COPY.reading}
      </p>
    );
  if (read.phase === 'failed')
    return (
      <p role="alert" className="px-2 py-2 text-body">
        {PDF_SIGNATURES_COPY.failed}
      </p>
    );
  if (read.signatures.length === 0)
    return <p className="px-2 py-2 text-body text-(--office-muted)">{PDF_SIGNATURES_COPY.none}</p>;

  const download = (at: number, signature: FileSignature) => {
    void engine.signatureCertificate(at).then(
      (bytes) => {
        if (!bytes) return debugLog(`[pdf] certificate-missing at=${at}`);
        downloadBlob(
          new Blob([bytes], { type: 'application/pkix-cert' }),
          signatureCertificateName(signature),
        );
      },
      (error: unknown) => debugLog(`[pdf] certificate-failed reason=${String(error)}`),
    );
  };

  return (
    <ul ref={list} aria-label="Signatures" className="flex flex-col gap-1 py-1">
      {read.signatures.map((signature, at) => (
        <SignatureRow
          key={at}
          signature={signature}
          at={at}
          onOpen={signatures.check}
          onDownload={download}
          verification={verificationAdding}
          onViewVersion={onViewVersion}
          onCompareVersion={onCompareVersion}
          changes={signatures.changes.get(at)}
          onReadChanges={readChanges}
          start={focused?.at === at}
        />
      ))}
    </ul>
  );
}
