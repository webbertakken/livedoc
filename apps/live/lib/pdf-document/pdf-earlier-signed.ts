// The signatures panel's "Signed an earlier version" rows (docs/specs/035-pdf-documents/signing.md "Changes after a
// signature"; version-history.md "The signed versions on the signatures panel"): the versions a signed replacement
// opened and pinned, whose file the stored file no longer carries as its first bytes. A later addition (another
// signature, marks written in) keeps the signed bytes as the stored file's prefix, and the panel lists those signatures
// as the file's own; a rewrite drops them, and they are listed here, newest first, each opening version history on it.
import type { PdfVersionDto } from '@livedoc/api-schema';
import { isBlobKey, type BlobKey } from '@livedoc/document';
import { signedVersionTitle } from './pdf-version-list';

/** One row: the version, titled for its signer and day. */
export type PdfEarlierSigned = { readonly id: string; readonly title: string };

/** The copy (default). */
export const PDF_EARLIER_SIGNED_COPY = {
  heading: 'Signed an earlier version',
} as const;

/** The pinned signed versions on another stored file than now's, newest first: those that may have been rewritten. */
export function signedVersionsElsewhere(
  versions: readonly PdfVersionDto[],
  stored: BlobKey,
): (PdfVersionDto & { blob: BlobKey })[] {
  return versions
    .filter(
      (version): version is PdfVersionDto & { blob: BlobKey } =>
        version.pinned &&
        version.reason === 'signed' &&
        isBlobKey(version.blob) &&
        version.blob !== stored,
    )
    .sort((a, b) => b.takenAt - a.takenAt);
}

/** Whether `now` starts with every byte of `signed`: the signed file kept as its prefix, its signatures still its own. */
export function carriesSigned(signed: Uint8Array, now: Uint8Array): boolean {
  if (now.byteLength < signed.byteLength) return false;
  for (let at = 0; at < signed.byteLength; at += 1) if (signed[at] !== now[at]) return false;
  return true;
}

/**
 * The rows: each signed version elsewhere whose file the stored file no longer carries. A version whose file cannot be
 * read is left out, said in the log by the caller.
 */
export async function earlierSignedRows({
  versions,
  stored,
  readStored,
  readBlob,
  locale,
}: {
  versions: readonly PdfVersionDto[];
  stored: BlobKey;
  readStored: () => Promise<Uint8Array>;
  readBlob: (key: BlobKey) => Promise<Uint8Array>;
  locale?: string;
}): Promise<{ rows: PdfEarlierSigned[]; unread: number }> {
  const elsewhere = signedVersionsElsewhere(versions, stored);
  if (elsewhere.length === 0) return { rows: [], unread: 0 };
  const now = await readStored();
  const rows: PdfEarlierSigned[] = [];
  let unread = 0;
  for (const version of elsewhere) {
    const signed = await readBlob(version.blob).catch(() => null);
    if (!signed) unread += 1;
    else if (!carriesSigned(signed, now))
      rows.push({ id: version.id, title: version.name ?? signedVersionTitle(version, locale) });
  }
  return { rows, unread };
}
