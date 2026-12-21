// A version as each versioned kind's wire says it (docs/specs/034-text-documents/live-editing-and-storage.md "The api";
// docs/specs/035-pdf-documents/version-history.md "The api"): a text document's, and a PDF's with what it stands on.
import type {
  PdfStoredToldReason,
  PdfVersionDto,
  TextDocumentVersionDto,
} from '@livedoc/api-schema';
import { versionDto, type VersionRow } from './version-rows';
import type { VersionedFrame } from './version-write';

/** A PDF document's version: a text document's, with its term, file, reason and pin. */
export const pdfVersionDto = (row: VersionRow): PdfVersionDto => ({
  ...versionDto(row),
  term: row.term,
  blob: row.blob,
  reason: row.reason as PdfStoredToldReason | null,
  pinned: row.pinned,
});

/** The version as the kind's wire says it. */
export const wireVersion = (
  frame: VersionedFrame,
  row: VersionRow,
): TextDocumentVersionDto | PdfVersionDto =>
  frame === 'pdf' ? pdfVersionDto(row) : versionDto(row);
