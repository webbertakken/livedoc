'use client';

// The left panel's signatures (docs/specs/035-pdf-documents/signing.md "The signatures panel"): each certificate
// signature as a row of words, in order: intact, changed or can't be checked, whom the certificate names, what it
// covers, when, the reason, what a certification allows and what LiveDoc has not checked; Details discloses the
// certificate and Download certificate. Read-only, for every role.
import { useId, useState } from 'react';
import {
  lucideCircleCheck,
  lucideCircleHelp,
  lucideDownload,
  lucideTriangleAlert,
} from '@livedoc/icons/lucide';
import type { IconPrim } from '@livedoc/icons';
import type { FileSignature, PdfEngine, SignatureCheck } from '@livedoc/pdf-documents';
import { Glyph, Prims } from '@livedoc/ui';
import { debugLog } from '@/lib/debug-log';
import { downloadBlob } from '@/lib/download-blob';
import {
  PDF_SIGNATURES_COPY,
  signatureCertificateName,
  signatureRow,
} from '@/lib/pdf-document/pdf-signatures';
import type { PdfSignatures } from '@/lib/pdf-document/usePdfSignatures';

const GLYPHS: Readonly<Record<SignatureCheck, readonly IconPrim[]>> = {
  intact: lucideCircleCheck,
  changed: lucideTriangleAlert,
  unchecked: lucideCircleHelp,
  'not-yet': lucideCircleHelp,
};

const BUTTON =
  'touch-target relative inline-flex h-row items-center gap-1.5 self-start rounded-full border border-(--office-line) px-3 text-body text-(--office-primary) outline-none hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus)';

const DISCLOSE =
  'touch-target relative self-start rounded-control px-1 text-supporting text-(--office-primary) underline outline-none hover:bg-(--office-hover) focus-visible:ring-2 focus-visible:ring-(--office-focus)';

function SignatureRow({
  signature,
  at,
  onOpen,
  onDownload,
}: {
  signature: FileSignature;
  at: number;
  /** Details opened: a row not yet checked is checked. */
  onOpen: (at: number) => void;
  onDownload: (at: number, signature: FileSignature) => void;
}) {
  const [open, setOpen] = useState(false);
  const detailsId = useId();
  const row = signatureRow(signature);
  return (
    <li
      aria-label={row.label}
      data-pdf-signature={at}
      data-pdf-signature-check={signature.check}
      className="flex flex-col gap-1 rounded-control px-2 py-2"
    >
      <span className="flex items-start gap-2 text-body font-medium">
        <span aria-hidden="true" className="mt-0.5 flex shrink-0 text-(--office-icon)">
          <Glyph size={16} units={24}>
            <Prims prims={GLYPHS[signature.check]} />
          </Glyph>
        </span>
        {row.state}
      </span>
      <span className="text-body break-words">{row.signer}</span>
      {row.covers ? <span className="text-supporting">{row.covers}</span> : null}
      {row.when ? <span className="text-supporting text-(--office-muted)">{row.when}</span> : null}
      {row.reason ? <span className="text-supporting break-words">{row.reason}</span> : null}
      {row.certifies ? <span className="text-supporting">{row.certifies}</span> : null}
      <span className="text-supporting text-(--office-muted)">
        {PDF_SIGNATURES_COPY.notChecked}
      </span>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={detailsId}
        className={DISCLOSE}
        onClick={() => {
          if (!open && signature.check === 'not-yet') onOpen(at);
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

export function PdfSignaturesPanel({
  signatures,
  engine,
}: {
  signatures: PdfSignatures;
  engine: Pick<PdfEngine, 'signatureCertificate'>;
}) {
  const { read } = signatures;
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
    <ul aria-label="Signatures" className="flex flex-col gap-1 py-1">
      {read.signatures.map((signature, at) => (
        <SignatureRow
          key={at}
          signature={signature}
          at={at}
          onOpen={signatures.check}
          onDownload={download}
        />
      ))}
    </ul>
  );
}
