// objects.md "Pictures" (a picture kept as it came, others drawn into a PNG, one too large added smaller only once
// asked, held for the document by its key), "Errors" (each refusal in the spec's words).
import { jpegOfSize, pngOfSize } from '@livedoc/api-schema/testing-photos';
import { describe, expect, it, vi } from 'vitest';
import { blobKeyOf } from '@livedoc/document';
import { PDF_PICTURE_MAX_BYTES, PDF_PICTURE_MAX_SIDE_PX } from '@livedoc/pdf-documents';
import { ApiError } from '@/lib/api/core';
import type { PictureDrawing } from './custom-stamp-picture';
import {
  addPagePicture,
  keepPagePicture,
  PAGE_PICTURE_COPY,
  PAGE_PICTURE_LARGER,
  sniffPagePicture,
} from './pdf-page-picture';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
const { debugLog } = await import('@/lib/debug-log');

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG = [0xff, 0xd8, 0xff, 0xe0];
const bytesOf = (head: number[] | string, size = 64): Uint8Array<ArrayBuffer> => {
  const start = typeof head === 'string' ? [...new TextEncoder().encode(head)] : head;
  const bytes = new Uint8Array(Math.max(size, start.length));
  bytes.set(start);
  return bytes;
};

/** A browser that reads a picture of `size`, and encodes a drawing in `bytesAt(width)` bytes. */
function drawingOf(
  size: { width: number; height: number } | null,
  bytesAt: (width: number) => number = () => 100,
): PictureDrawing<string> & { encode: ReturnType<typeof vi.fn> } {
  return {
    read: vi.fn(async () => (size ? { ...size, held: 'picture' } : null)),
    encode: vi.fn(async (_held, at: { width: number }, type: string) =>
      bytesOf(type === 'png' ? PNG : JPEG, bytesAt(at.width)),
    ),
    page: vi.fn(async () => null),
  };
}

describe('sniffPagePicture', () => {
  it('knows each picture a page takes by its bytes, and no PDF', () => {
    expect(sniffPagePicture(bytesOf(PNG))).toBe('png');
    expect(sniffPagePicture(bytesOf(JPEG))).toBe('jpeg');
    expect(sniffPagePicture(bytesOf('GIF89a'))).toBe('gif');
    expect(sniffPagePicture(bytesOf('GIF87a'))).toBe('gif');
    expect(sniffPagePicture(bytesOf('RIFF\0\0\0\0WEBPVP8 '))).toBe('webp');
    expect(sniffPagePicture(bytesOf('\0\0\0\x1cftypavif'))).toBe('avif');
    expect(sniffPagePicture(bytesOf('\0\0\0\x1cftypavis'))).toBe('avif');
    expect(sniffPagePicture(bytesOf('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBe('svg');
    expect(sniffPagePicture(bytesOf('%PDF-1.7\n'))).toBeNull();
    expect(sniffPagePicture(bytesOf('RIFF\0\0\0\0WAVE'))).toBeNull();
    expect(sniffPagePicture(bytesOf('hello'))).toBeNull();
  });
});

describe('keepPagePicture', () => {
  it('keeps a PNG and a JPEG as they came', async () => {
    const drawing = drawingOf({ width: 800, height: 600 });
    const png = pngOfSize(64);
    expect(await keepPagePicture(png, drawing)).toEqual({
      ok: true,
      bytes: png,
      picture: { type: 'png', width: 800, height: 600 },
    });
    const jpeg = jpegOfSize(64);
    expect(await keepPagePicture(jpeg, drawing)).toMatchObject({ ok: true, bytes: jpeg });
    expect(drawing.encode).not.toHaveBeenCalled();
  });

  it('draws a GIF, a WebP, an AVIF and an SVG into a PNG, held to its longest side', async () => {
    const drawing = drawingOf({ width: PDF_PICTURE_MAX_SIDE_PX * 2, height: 100 });
    const kept = await keepPagePicture(bytesOf('GIF89a'), drawing);
    expect(kept).toMatchObject({
      ok: true,
      picture: { type: 'png', width: PDF_PICTURE_MAX_SIDE_PX, height: 50 },
    });
    expect(drawing.encode).toHaveBeenCalledWith(
      'picture',
      { width: PDF_PICTURE_MAX_SIDE_PX, height: 50 },
      'png',
    );
  });

  it('asks before drawing smaller one past its bytes or its side, then draws it in its own form', async () => {
    const big = jpegOfSize(PDF_PICTURE_MAX_BYTES + 1);
    const drawing = drawingOf({ width: 2000, height: 1000 }, (width) => width * 1000);
    expect(await keepPagePicture(big, drawing)).toEqual({ ok: false, reason: 'larger' });
    expect(drawing.encode).not.toHaveBeenCalled();
    const kept = await keepPagePicture(big, drawing, true);
    expect(kept).toMatchObject({ ok: true, picture: { type: 'jpeg' } });
    expect(kept.ok && kept.bytes.byteLength).toBeLessThanOrEqual(PDF_PICTURE_MAX_BYTES);
    const wide = drawingOf({ width: PDF_PICTURE_MAX_SIDE_PX + 1, height: 10 });
    expect(await keepPagePicture(pngOfSize(64), wide)).toEqual({ ok: false, reason: 'larger' });
  });

  it('refuses one no smaller drawing fits, and one the browser does not read', async () => {
    const huge = drawingOf({ width: 2000, height: 1000 }, () => PDF_PICTURE_MAX_BYTES + 1);
    expect(await keepPagePicture(bytesOf('GIF89a'), huge, true)).toEqual({
      ok: false,
      reason: 'too_large',
    });
    expect(await keepPagePicture(bytesOf(PNG), drawingOf(null))).toEqual({
      ok: false,
      reason: 'unreadable',
    });
    expect(await keepPagePicture(bytesOf('%PDF-'), drawingOf({ width: 1, height: 1 }))).toEqual({
      ok: false,
      reason: 'unreadable',
    });
  });
});

describe('addPagePicture', () => {
  it('sends the picture kept for the document by its key, logged', async () => {
    const send = vi.fn(async () => {});
    const bytes = pngOfSize(64);
    const key = await blobKeyOf(bytes);
    expect(await addPagePicture(bytes, drawingOf({ width: 40, height: 30 }), send)).toEqual({
      ok: true,
      picture: { key, type: 'png', width: 40, height: 30 },
      bytes: 64,
    });
    expect(send).toHaveBeenCalledWith(key, bytes);
    expect(debugLog).toHaveBeenCalledWith('[pdf] picture-added bytes=64 type=png');
  });

  it('says files full, too large or not added as the send is refused, sending nothing unread', async () => {
    const refused = (error: unknown) =>
      addPagePicture(bytesOf(PNG), drawingOf({ width: 4, height: 4 }), async () =>
        Promise.reject(error),
      );
    expect(await refused(new ApiError('blob', 402, 'usage_exceeded'))).toEqual({
      ok: false,
      reason: 'files_full',
    });
    expect(await refused(new ApiError('blob', 413, 'file_too_large'))).toEqual({
      ok: false,
      reason: 'too_large',
    });
    expect(await refused(new Error('offline'))).toEqual({ ok: false, reason: 'failed' });
    const send = vi.fn(async () => {});
    expect(await addPagePicture(bytesOf('nope'), drawingOf(null), send)).toEqual({
      ok: false,
      reason: 'unreadable',
    });
    expect(send).not.toHaveBeenCalled();
    expect(debugLog).toHaveBeenCalledWith('[pdf] picture-refused reason=unreadable');
  });

  it('words each refusal and the question as the spec does', () => {
    expect(PAGE_PICTURE_COPY).toEqual({
      unreadable: 'That picture couldn’t be read. Choose a PNG, JPEG, GIF, WebP, AVIF or SVG.',
      too_large: 'That picture is too large. Choose a smaller one.',
      files_full: 'Your files are full. Free some space, then try again.',
      failed: 'That picture couldn’t be added. Try again.',
    });
    expect(PAGE_PICTURE_LARGER.message).toBe(
      'This picture is too large to add as it is. Add it smaller?',
    );
    expect(PAGE_PICTURE_LARGER.confirm).toBe('Scale down');
  });
});
