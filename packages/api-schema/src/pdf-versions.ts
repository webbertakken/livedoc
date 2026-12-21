// A PDF document's versions on the wire (docs/specs/035-pdf-documents/version-history.md "The api"): a text document's,
// with what a PDF's version stands on: its term, its stored file, why a replacement opened it, and whether it is kept
// for good; one read whole carries an earlier term's kept live changes.
import type { PdfStoredToldReason } from './room-messages';
import type {
  TextDocumentLastEditDto,
  TextDocumentVersionDto,
  TextDocumentVersionReadDto,
} from './text-document-versions';

export type PdfVersionDto = TextDocumentVersionDto & {
  /** Its term: a stored file's time as the tab's stored file. */
  term: number;
  /** The stored file it stood on; null before the room named one. */
  blob: string | null;
  /** Why the stored file was replaced, for the version a replacement opened. */
  reason: PdfStoredToldReason | null;
  /** Kept for good with a name the reader says ("Signed by <name>, <date>"), which can't be removed. */
  pinned: boolean;
};

/** What a name or restore answers: the version as it now stands. */
export type PdfVersionWriteDto = { version: PdfVersionDto };

/** The versions, newest first, the tab's last edit, and the term it is in now. */
export type PdfVersionListDto = {
  versions: PdfVersionDto[];
  lastEdit: TextDocumentLastEditDto | null;
  term: number;
};

/**
 * One version read whole: a text document's parts (its snapshot and the one before it in its term), and, for a
 * version of an earlier term, that term's kept live changes (a Yjs update, base64); null for the current term's.
 */
export type PdfVersionReadDto = Omit<TextDocumentVersionReadDto, 'version'> & {
  version: PdfVersionDto;
  changes: string | null;
};

export type PdfVersionError =
  | 'version_name_too_long'
  | 'version_name_invalid'
  | 'named_versions_full'
  | 'version_not_found'
  | 'version_signed'
  | 'blob_missing';
