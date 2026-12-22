// A file's `FileAttachment` read as a Pinned file (docs/specs/035-pdf-documents/marks.md "In the file"): only where
// LiveDoc's private entry names the key of the bytes it embeds, so a file can never make a Pinned file of a blob it
// does not carry. The bytes are hashed once a file is open, by annotation, as a page's marks are read again and again.
import { isBlobKey } from '@livedoc/document';
import { sha256Fallback } from '@livedoc/items';
import type { FileMark } from '../engine-contract';
import { PDF_NAME_MAX_CHARS, PDF_PINNED_FILE_MAX_BYTES } from '../limits';
import type { Box, PinnedFile } from '../mark';
import { PINNED_FILE_KEY } from './annotation-entries';
import { attachmentBytes } from './read-embedded-files';
import type { ReaderFile } from './reader-file';

const hex = (digest: Uint8Array): string =>
  Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');

// What each open file's Pinned files were found to hold, by annotation id: a file read once, never hashed again.
const found = new WeakMap<ReaderFile, Map<string, PinnedFile | null>>();

/** The file a `FileAttachment` holds as LiveDoc pinned it, or null where it is not LiveDoc's or its bytes differ. */
export function readPinnedFile(
  file: ReaderFile,
  annotation: number,
  mark: Pick<FileMark, 'id'>,
): PinnedFile | null {
  const known = found.get(file) ?? new Map<string, PinnedFile | null>();
  found.set(file, known);
  if (known.has(mark.id)) return known.get(mark.id)!;
  const pinned = pinnedOf(file, annotation);
  known.set(mark.id, pinned);
  return pinned;
}

function pinnedOf(file: ReaderFile, annotation: number): PinnedFile | null {
  const { p } = file;
  const key = file.written(80, (buffer, size) =>
    p.FPDFAnnot_GetStringValue(annotation, PINNED_FILE_KEY, buffer, size),
  );
  if (!isBlobKey(key)) return null;
  const attachment = p.FPDFAnnot_GetFileAttachment(annotation);
  if (!attachment) return null;
  const read = attachmentBytes(file, attachment, PDF_PINNED_FILE_MAX_BYTES);
  if (!read.ok || hex(sha256Fallback(read.bytes)) !== key) return null;
  return {
    key,
    name: file.written(PDF_NAME_MAX_CHARS, (buffer, size) =>
      p.FPDFAttachment_GetName(attachment, buffer, size),
    ),
    size: read.bytes.byteLength,
    type: file.written(PDF_NAME_MAX_CHARS, (buffer, size) =>
      p.FPDFAttachment_GetSubtype(attachment, buffer, size),
    ),
  };
}

/** The value a Pinned file is parsed from, its box the file's `Rect`. */
export const pinnedValue = (rect: Box, pinned: PinnedFile) => ({
  kind: 'pinned',
  rect,
  file: pinned,
});
