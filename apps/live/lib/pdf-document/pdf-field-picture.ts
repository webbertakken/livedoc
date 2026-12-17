// A picture field's picture (docs/specs/035-pdf-documents/fields.md "Picture fields", "Errors"): a file chosen, kept as
// a custom stamp's picture is (held to its side and its bytes, an SVG or a PDF's first page drawn into a PNG), and
// held for the document by its key before the value names it. A refusal is said in the spec's words.
import { blobKeyOf, type BlobKey } from '@livedoc/document';
import type { FieldPicture } from '@livedoc/pdf-documents';
import { ApiError } from '@/lib/api/core';
import { debugLog } from '@/lib/debug-log';
import { keepPicture, type PictureDrawing } from './custom-stamp-picture';

/** What a person sees when a picture is not kept, by why (fields.md "Errors"). */
export const FIELD_PICTURE_COPY = {
  unreadable: 'That picture couldn’t be read. Choose a PNG, JPEG, SVG or PDF.',
  too_large: 'That picture is too large. Choose a smaller one.',
  files_full: 'Your files are full. Free some space, then try again.',
  failed: 'That picture couldn’t be added. Try again.',
} as const;

export type FieldPictureRefusal = keyof typeof FIELD_PICTURE_COPY;

export type FieldPictureKept =
  | { readonly ok: true; readonly picture: FieldPicture }
  | { readonly ok: false; readonly reason: FieldPictureRefusal };

/** Sends bytes for the open document, by their key (pdf-home.ts `pdfBlobSendOf`). */
export type FieldPictureSend = (key: BlobKey, bytes: Uint8Array<ArrayBuffer>) => Promise<void>;

/** The files a picture field takes, as the browser's file picker offers them. */
export const FIELD_PICTURE_ACCEPT = 'image/png,image/jpeg,image/svg+xml,application/pdf';

/** Why a picture was not sent, by the api's refusal: files full, too large, or failed. */
export const pictureSendRefusal = (error: unknown): 'files_full' | 'too_large' | 'failed' => {
  const code = error instanceof ApiError ? error.code : null;
  if (code === 'usage_exceeded') return 'files_full';
  if (code === 'file_too_large') return 'too_large';
  return 'failed';
};

/** The picture of a chosen file kept and sent by `send`; or why it was not, logged. */
export async function keepFieldPicture<Held>(
  bytes: Uint8Array<ArrayBuffer>,
  drawing: PictureDrawing<Held>,
  send: FieldPictureSend,
): Promise<FieldPictureKept> {
  const kept = await keepPicture(bytes, drawing);
  if (!kept.ok) {
    debugLog(`[pdf] field-picture-refused reason=${kept.refusal}`);
    return { ok: false, reason: kept.refusal };
  }
  const { picture } = kept;
  try {
    const key = await blobKeyOf(picture.bytes);
    await send(key, picture.bytes);
    return {
      ok: true,
      picture: { key, type: picture.type, width: picture.width, height: picture.height },
    };
  } catch (error) {
    const reason = pictureSendRefusal(error);
    debugLog(`[pdf] field-picture-refused reason=${reason}`, String(error));
    return { ok: false, reason };
  }
}

/** Asks the person for one picture file; its bytes, or null where they chose none. */
export function choosePictureFile(): Promise<Uint8Array<ArrayBuffer> | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = FIELD_PICTURE_ACCEPT;
    input.addEventListener('change', () => {
      const file = input.files?.[0];
      if (!file) return resolve(null);
      void file.arrayBuffer().then(
        (buffer) => resolve(new Uint8Array(buffer)),
        () => resolve(null),
      );
    });
    input.addEventListener('cancel', () => resolve(null));
    input.click();
  });
}
