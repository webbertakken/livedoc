// The open password handed from a protection to the engine that opens the protected file
// (docs/specs/035-pdf-documents/redaction-and-protection.md "Writing it"): the person who set it is not asked it again.
// Held in this page's memory by the new stored file's key, taken once, and never stored, logged or sent.
import type { BlobKey } from '@livedoc/document';

const handed = new Map<BlobKey, string>();

export const PdfPasswordHandoff = {
  /** Holds `password` for the engine that opens `storedFile` next. */
  give: (storedFile: BlobKey, password: string): void => {
    handed.set(storedFile, password);
  },
  /** The password held for `storedFile`, gone once taken; null for none. */
  take: (storedFile: BlobKey): string | null => {
    const password = handed.get(storedFile) ?? null;
    handed.delete(storedFile);
    return password;
  },
  /** Forgets what was held for `storedFile`: the file never became the stored file. */
  drop: (storedFile: BlobKey): void => {
    handed.delete(storedFile);
  },
} as const;
