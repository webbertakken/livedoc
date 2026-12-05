// Asking the room to replace a PDF document's stored file (docs/specs/035-pdf-documents/live-editing-and-storage.md
// "Replacing the stored file"; saving.md "When the stored file is replaced"): the new file is stored for the document,
// then the room is asked to make it the stored file, with the fingerprint of the live changes it holds. Shared by every
// trigger and every caller: the editor's budget, flattening and signing, and the command line's repository sync
// (files-print-and-sync.md "Repository sync").
import type { PdfReplacementRefusalName, PdfStoredReason } from '@livedoc/api-schema';
import { blobKeyOf, type BlobKey } from '@livedoc/document';

/** A replacement as a surface asks the room for it. */
export type PdfStoredAsking = {
  kind: 'pdf-stored';
  tabId: string;
  from: BlobKey;
  blob: BlobKey;
  size: number;
  pages: number;
  reason: PdfStoredReason;
  at: string;
};

/** How the room is reached for a replacement: storing the file, asking, and hearing a refusal. */
export type PdfStoredRoom = {
  /** Stores the new file's bytes for the document, unless they are held already. */
  store: (key: BlobKey, bytes: Uint8Array<ArrayBuffer>) => Promise<unknown>;
  /** Asks the room; true once it has made the file the stored file. */
  ask: (asking: PdfStoredAsking) => Promise<boolean>;
  /** Listens for the room refusing what this surface asked. */
  onRefused: (listener: (refusal: PdfReplacementRefusalName) => void) => () => void;
  /** Where a failure is told: the editor's debug log, the command line's own. */
  log: (line: string, detail?: string) => void;
};

export type PdfReplacement = {
  tabId: string;
  /** The stored file replaced, and the new file's pages. */
  storedFile: BlobKey;
  pages: number;
  reason: PdfStoredReason;
  bytes: Uint8Array<ArrayBuffer>;
  /** The fingerprint of the live changes the new file holds. */
  at: string;
  /** Whether nothing has changed since the file was made: asked again after it is stored. */
  stillSo?: () => boolean;
};

export type PdfReplaced =
  | { readonly outcome: 'asked'; readonly stored: boolean; readonly asking: PdfStoredAsking }
  | { readonly outcome: 'store-failed' | 'changed' };

/** Stores the new file and asks the room to make it the stored file. */
export async function replaceStoredFile(
  room: Pick<PdfStoredRoom, 'store' | 'ask' | 'log'>,
  replacement: PdfReplacement,
): Promise<PdfReplaced> {
  const { tabId, bytes, stillSo = () => true } = replacement;
  const blob = await blobKeyOf(bytes);
  try {
    await room.store(blob, bytes);
  } catch (error) {
    room.log(`[pdf] replace-store-failed tab=${tabId}`, String(error));
    return { outcome: 'store-failed' };
  }
  if (!stillSo()) return { outcome: 'changed' };
  const asking: PdfStoredAsking = {
    kind: 'pdf-stored',
    tabId,
    from: replacement.storedFile,
    blob,
    size: bytes.byteLength,
    pages: replacement.pages,
    reason: replacement.reason,
    at: replacement.at,
  };
  return { outcome: 'asked', stored: await room.ask(asking), asking };
}

/** A replacement asked by a person's act: made, refused by the room by name, or never asked. */
export type PdfActReplaced =
  | { readonly outcome: 'stored' }
  | { readonly outcome: 'refused'; readonly refusal: PdfReplacementRefusalName | null }
  | { readonly outcome: 'store-failed' | 'changed' };

/**
 * Stores the new file and asks the room, hearing a refusal as its answer: the room tells a refusal on its own and never
 * confirms the ask, so a refusal heard settles it. For a person's act (flattening, signing), which waits on the room.
 */
export async function replaceHearingRefusal(
  room: PdfStoredRoom,
  replacement: PdfReplacement,
): Promise<PdfActReplaced> {
  let refusal: PdfReplacementRefusalName | null = null;
  let heard: () => void = () => {};
  const refused = new Promise<false>((resolve) => {
    heard = () => resolve(false);
  });
  const offRefused = room.onRefused((name) => {
    refusal = name;
    heard();
  });
  try {
    const replaced = await replaceStoredFile(
      {
        store: room.store,
        ask: (asking) => Promise.race([room.ask(asking), refused]),
        log: room.log,
      },
      replacement,
    );
    if (replaced.outcome !== 'asked') return { outcome: replaced.outcome };
    return replaced.stored ? { outcome: 'stored' } : { outcome: 'refused', refusal };
  } finally {
    offRefused();
  }
}

/** Settles true once `isSaved` holds, false when it has not within `waitMs`, looking every `stepMs`. */
export async function untilSaved(isSaved: () => boolean, waitMs: number, stepMs: number) {
  for (let waited = 0; !isSaved(); waited += stepMs) {
    if (waited >= waitMs) return false;
    await new Promise((resolve) => setTimeout(resolve, stepMs));
  }
  return true;
}
