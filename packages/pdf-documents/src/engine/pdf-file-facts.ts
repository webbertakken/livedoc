// A file read as it joins Combine files (docs/specs/035-pdf-documents/organising-pages.md "Combining files"): how many
// pages it has, or what it asks before it can be combined: its open password, or, where it asks not to have its pages
// organised, its permissions password. The bytes handed in are never touched.
import { PDF } from '@libpdf/core';
import type { PdfFileFacts } from '../engine-contract';

/** The file's facts, opened with `password` where one is given. */
export async function pdfFileFacts(
  bytes: Uint8Array,
  password: string | null,
): Promise<PdfFileFacts> {
  let pdf: PDF;
  try {
    pdf = await PDF.load(bytes.slice(), password === null ? undefined : { credentials: password });
  } catch {
    return { kind: 'unreadable' };
  }
  // A password that opens nothing, given to a file that opens without one, did not lift its limits.
  if (!pdf.isAuthenticated) {
    if (password === null) return { kind: 'locked', asks: 'open' };
    const bare = await pdfFileFacts(bytes, null);
    return bare.kind === 'locked' && bare.asks === 'permissions'
      ? bare
      : { kind: 'locked', asks: 'open' };
  }
  if (!pdf.getPermissions().assemble) return { kind: 'locked', asks: 'permissions' };
  const pages = pdf.getPageCount();
  return pages > 0 ? { kind: 'read', pages } : { kind: 'unreadable' };
}

/**
 * A file to insert as it is kept (organising-pages.md "Inserting"): the bytes as given where the file is not
 * protected, else the file with its protection lifted by `password`; null where it does not open with it, or asks not
 * to have its pages organised.
 */
export async function pdfFilePlain(
  bytes: Uint8Array,
  password: string | null,
): Promise<{ readonly bytes: Uint8Array<ArrayBuffer>; readonly pages: number } | null> {
  const facts = await pdfFileFacts(bytes, password);
  if (facts.kind !== 'read') return null;
  try {
    const pdf = await PDF.load(
      bytes.slice(),
      password === null ? undefined : { credentials: password },
    );
    if (!pdf.isEncrypted) return { bytes: bytes.slice(), pages: facts.pages };
    pdf.removeProtection({ ignorePermissions: true });
    return { bytes: (await pdf.save()) as Uint8Array<ArrayBuffer>, pages: facts.pages };
  } catch {
    return null;
  }
}
