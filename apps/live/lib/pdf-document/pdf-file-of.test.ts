// docs/specs/035-pdf-documents/pdf-document.md: a PDF LiveDoc writes and keeps (combined, extracted, split, a copy, an
// embedded file opened) is stored as the bytes written, its size and its contents alike.
import { describe, expect, it } from 'vitest';
import { pdfFileOf } from './pdf-file-of';

describe('pdfFileOf', () => {
  it('reads as the view’s own bytes, never the rest of the buffer they sit in', async () => {
    const larger = new Uint8Array(65_536);
    const written = new TextEncoder().encode('%PDF-1.7\n%%EOF\n');
    larger.set(written);
    const file = pdfFileOf('Combined.pdf', larger.subarray(0, written.byteLength));
    expect(file.name).toBe('Combined.pdf');
    expect(file.size).toBe(written.byteLength);
    expect(new Uint8Array(await file.arrayBuffer())).toEqual(written);
  });
});
