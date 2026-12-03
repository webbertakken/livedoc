// fields.md "Picture fields" (a picture kept as a custom stamp's is, held for the document before the value names
// it), "Errors" (a file that is no picture, one too large, files full, one not kept).
import { describe, expect, it, vi } from 'vitest';
import { blobKeyOf } from '@livedoc/document';
import { ApiError } from '@/lib/api/core';
import type { PictureDrawing } from './custom-stamp-picture';
import { FIELD_PICTURE_COPY, keepFieldPicture } from './pdf-field-picture';

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const png = (): Uint8Array<ArrayBuffer> => {
  const bytes = new Uint8Array(64);
  bytes.set(PNG);
  return bytes;
};
const drawing: PictureDrawing<string> = {
  read: async () => ({ width: 40, height: 30, held: 'picture' }),
  encode: async () => png(),
  page: async () => null,
};

describe('keepFieldPicture', () => {
  it('keeps a picture as a custom stamp’s is, sent for the document by its key', async () => {
    const send = vi.fn(async () => {});
    const bytes = png();
    const kept = await keepFieldPicture(bytes, drawing, send);
    const key = await blobKeyOf(bytes);
    expect(kept).toEqual({ ok: true, picture: { key, type: 'png', width: 40, height: 30 } });
    expect(send).toHaveBeenCalledWith(key, bytes);
  });

  it('refuses a file that is no picture, sending nothing', async () => {
    const send = vi.fn(async () => {});
    expect(
      await keepFieldPicture(new TextEncoder().encode('GIF89a') as never, drawing, send),
    ).toEqual({
      ok: false,
      reason: 'unreadable',
    });
    expect(send).not.toHaveBeenCalled();
  });

  it('says files full, too large or not kept as the send is refused', async () => {
    const refused = (error: unknown) =>
      keepFieldPicture(png(), drawing, async () => Promise.reject(error));
    expect(await refused(new ApiError('blob', 402, 'usage_exceeded'))).toEqual({
      ok: false,
      reason: 'files_full',
    });
    expect(await refused(new ApiError('blob', 413, 'file_too_large'))).toEqual({
      ok: false,
      reason: 'too_large',
    });
    expect(await refused(new Error('offline'))).toEqual({ ok: false, reason: 'failed' });
  });

  it('words each refusal as the spec does', () => {
    expect(FIELD_PICTURE_COPY).toEqual({
      unreadable: 'That picture couldn’t be read. Choose a PNG, JPEG, SVG or PDF.',
      too_large: 'That picture is too large. Choose a smaller one.',
      files_full: 'Your files are full. Free some space, then try again.',
      failed: 'That picture couldn’t be added. Try again.',
    });
  });
});
