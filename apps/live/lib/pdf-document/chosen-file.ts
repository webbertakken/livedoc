// A file a person chose for a PDF to hold (docs/specs/035-pdf-documents/marks.md "Making a mark": A Pinned file;
// document-tools.md "Changing embedded files"): chosen or dropped, then sent to the blob store as the person's own, up
// to a size, its name and type cleaned as an embedded file's are. What a Pinned file and an embedded file both hold.
import { blobKeyOf, type BlobKey } from '@livedoc/document';
import { EmbeddedFile } from '@livedoc/pdf-documents';
import { ApiError } from '@/lib/api/core';
import { debugLog } from '@/lib/debug-log';

/** A file as a person chose it: its name, its type as the browser says, and its bytes read when needed. */
export type ChosenFile = {
  readonly name: string;
  readonly type: string;
  readonly size: number;
  readonly bytes: () => Promise<Uint8Array<ArrayBuffer>>;
};

/** A chosen file kept as a blob: its key, its name and type cleaned, its size. */
export type SentFile = {
  readonly key: BlobKey;
  readonly name: string;
  readonly size: number;
  readonly type: string;
};

/** Why a chosen file was not kept: too large, the person's files full, or the send failed. */
export type SentFileRefusal = 'too_large' | 'files_full' | 'failed';

export type FileSent =
  | { readonly ok: true; readonly file: SentFile }
  | { readonly ok: false; readonly reason: SentFileRefusal };

/** The name a file is kept under where the browser gives one that cleans to nothing. */
export const UNNAMED_FILE = 'file';

/** A browser's file as a chosen file. */
export const chosenOf = (file: File): ChosenFile => ({
  name: file.name,
  type: file.type,
  size: file.size,
  bytes: async () => new Uint8Array(await file.arrayBuffer()),
});

/** Asks the person for files of any type, several where `several`; none where they chose none. */
export function chooseFiles(several = false): Promise<ChosenFile[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = several;
    input.addEventListener('change', () => resolve([...(input.files ?? [])].map(chosenOf)));
    input.addEventListener('cancel', () => resolve([]));
    input.click();
  });
}

const refusalOf = (error: unknown): SentFileRefusal =>
  error instanceof ApiError && error.code === 'usage_exceeded'
    ? 'files_full'
    : error instanceof ApiError && error.code === 'file_too_large'
      ? 'too_large'
      : 'failed';

/** The chosen file, at most `most` bytes, sent to the blob store by `send`; or why it was not, a failure logged as
 *  `failed`. */
export async function sendChosenFile(
  chosen: ChosenFile,
  send: (key: BlobKey, bytes: Uint8Array<ArrayBuffer>) => Promise<void>,
  { most, failed }: { readonly most: number; readonly failed: string },
): Promise<FileSent> {
  if (chosen.size > most) return { ok: false, reason: 'too_large' };
  try {
    const bytes = await chosen.bytes();
    if (bytes.byteLength > most) return { ok: false, reason: 'too_large' };
    const key = await blobKeyOf(bytes);
    await send(key, bytes);
    const said = EmbeddedFile.of({
      name: chosen.name,
      size: bytes.byteLength,
      type: chosen.type,
      description: '',
    });
    return {
      ok: true,
      file: { key, name: said.name || UNNAMED_FILE, size: bytes.byteLength, type: said.type },
    };
  } catch (error) {
    debugLog(failed, String(error));
    return { ok: false, reason: refusalOf(error) };
  }
}
