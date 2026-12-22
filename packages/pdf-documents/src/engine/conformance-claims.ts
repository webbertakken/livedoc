// A PDF's conformance claims in the file (docs/specs/035-pdf-documents/saving.md "Conformance claims"): PDF/A, PDF/UA
// and PDF/X, read from its metadata and, for the older PDF/X, its information dictionary; and taken out of a file
// written otherwise than the stored one, since nothing here can prove that it still meets the standard.
import { PdfString, type PDF } from '@libpdf/core';
import type { PdfEngineLog } from '../engine-contract';
import { PDF_PROPERTY_MAX_CHARS } from '../limits';
import { Xmp, type ConformanceClaim } from '../xmp-metadata';
import { identify } from './file-identifier';
import { infoDictOf } from './info-entries';
import { metadataOf, xmpTextOf } from './metadata-stream';
import { openWriter } from './writer';

/** The information dictionary's entries an older PDF/X file claims in (ISO 15930-1, -3). */
const PDFX_INFO_KEYS = ['GTS_PDFXConformance', 'GTS_PDFXVersion'] as const;

/** The claims a file makes, as Properties names them: "PDF/A-2b", "PDF/UA-1", "PDF/X-4". */
export function claimsOf(pdf: PDF): readonly string[] {
  const text = xmpTextOf(pdf);
  const claims = typeof text === 'string' ? (Xmp.read(text)?.conformance ?? []) : [];
  if (claims.some((claim) => claim.startsWith('PDF/X'))) return claims;
  const info = infoDictOf(pdf);
  const older = PDFX_INFO_KEYS.map((key) => info?.get(key)).find(
    (value): value is PdfString => value instanceof PdfString,
  );
  return older ? [...claims, older.asString().slice(0, PDF_PROPERTY_MAX_CHARS)] : claims;
}

/** Takes every claim out of the file, the rest of its metadata as it was; answers which it made. */
export function removeClaims(pdf: PDF): readonly ConformanceClaim[] {
  const text = xmpTextOf(pdf);
  const cut = typeof text === 'string' ? Xmp.withoutClaims(text) : null;
  if (cut) metadataOf(pdf)!.setData(new TextEncoder().encode(cut.text));
  const claims = [...(cut?.claims ?? [])];
  const info = infoDictOf(pdf);
  const older = PDFX_INFO_KEYS.filter((key) => info?.has(key));
  for (const key of older) info!.delete(key);
  if (older.length > 0 && !claims.includes('pdfx')) claims.push('pdfx');
  return claims;
}

/** Says each claim taken out of a file written. */
export function logClaimsRemoved(log: PdfEngineLog, claims: readonly ConformanceClaim[]): void {
  for (const claim of claims) log(`[pdf] claim-removed claim=${claim}`);
}

/** A file claiming nothing, and how it was written so: `unchanged` where it made no claim, or cannot be read. */
export type Unclaimed = {
  readonly bytes: Uint8Array<ArrayBuffer>;
  readonly kind: 'unchanged' | 'addition' | 'rewrite';
};

/** `bytes` with an addition that takes its claims out, or written anew where it cannot take one. */
export async function withoutClaims(
  bytes: Uint8Array<ArrayBuffer>,
  password: string | null,
  log: PdfEngineLog,
): Promise<Unclaimed> {
  const pdf = await openWriter(bytes, password);
  const claims = pdf ? removeClaims(pdf) : [];
  if (!pdf || claims.length === 0) return { bytes, kind: 'unchanged' };
  await identify(pdf, bytes);
  const incremental = pdf.canSaveIncrementally() === null;
  const written = (await pdf.save({ incremental })) as Uint8Array<ArrayBuffer>;
  logClaimsRemoved(log, claims);
  return { bytes: written, kind: incremental ? 'addition' : 'rewrite' };
}
