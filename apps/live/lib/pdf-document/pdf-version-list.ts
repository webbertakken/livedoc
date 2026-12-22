// A PDF document's versions as the shell's panel lists them (docs/specs/035-pdf-documents/version-history.md "The
// mode"): a text document's rows, with the line a replacement's reason says, and a signed file's version titled for its
// signer, its name kept for good. The copy is the spec's `(default)`.
import type { PdfStoredToldReason, PdfVersionDto } from '@livedoc/api-schema';
import { type OfficeVersion, VERSION_SOMEONE } from '@/lib/office/office-version-list';

/** What each reason a stored file was replaced says under the version it opened. */
export const PDF_VERSION_REASON_LINES: Readonly<Record<PdfStoredToldReason, string>> = {
  budget: 'Changes written into the file',
  flattened: 'Flattened',
  scaled: 'Pages scaled',
  reduced: 'File size reduced',
  protected: 'Protected',
  unprotected: 'Protection removed',
  'hidden-removed': 'Hidden information removed',
  redacted: 'Redactions applied',
  recognised: 'Recognised text included',
  signed: 'Signed',
  sync: 'Replaced from the repository',
  replaced: 'Replaced with another file',
  restored: 'Restored an earlier file',
};

export const PDF_VERSION_COPY = {
  restoreText:
    'Your current PDF will revert to this version. You can always restore the current version later.',
  unreadable: 'This version can’t be shown.',
  fileGone: 'This version’s file is no longer kept.',
  versionGone: 'This version is no longer kept.',
  noEarlierFile: 'No earlier file is kept.',
  editorsName: 'Only editors can name versions.',
} as const;

/**
 * A signed file's version as it is titled until someone renames it, the date in the reader's own locale: "Signed by
 * Ada, 21 December 2026".
 */
export function signedVersionTitle(version: PdfVersionDto, locale?: string): string {
  const signer = version.takenBy?.name ?? VERSION_SOMEONE;
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'long' }).format(version.takenAt);
  return `Signed by ${signer}, ${date}`;
}

/** The version as the shell's panel lists it. */
export function pdfOfficeVersion(version: PdfVersionDto, locale?: string): OfficeVersion {
  return {
    ...version,
    name: version.name ?? (version.pinned ? signedVersionTitle(version, locale) : null),
    note: version.reason ? PDF_VERSION_REASON_LINES[version.reason] : null,
    pinned: version.pinned,
  };
}

/** The newest version that stands on an earlier term than now's: what Previous versions opens on; null for none. */
export function newestEarlierVersion(
  versions: readonly PdfVersionDto[],
  term: number,
): PdfVersionDto | null {
  return (
    [...versions].sort((a, b) => b.takenAt - a.takenAt).find((version) => version.term < term) ??
    null
  );
}
