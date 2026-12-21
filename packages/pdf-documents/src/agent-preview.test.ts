// agents.md "Reading": a page's picture is the engine's own drawing of one page, at the width asked, its longer side
// at most PDF_PREVIEW_MAX_PX, on paper; a page past the file, a protected file and one that does not open refused.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { previewPdfPage } from './agent-preview';
import type { PdfEngine } from './engine-contract';
import { createPdfEngine } from './engine/index';
import { pagePng } from './engine/page-png';
import { PDF_PREVIEW_MAX_PX } from './limits';
import { protectedPdf, readerWasm, textPdf } from './testing/fixtures';

let engine: PdfEngine;
beforeAll(async () => {
  engine = await createPdfEngine({ wasm: readerWasm() });
});
afterAll(() => engine.close());

/** A PNG's width, height and its first pixel, read back. */
async function readPng(png: Uint8Array) {
  const view = new DataView(png.buffer, png.byteOffset);
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  const idatLength = view.getUint32(33);
  expect(new TextDecoder().decode(png.subarray(37, 41))).toBe('IDAT');
  // zlib: two bytes of header, then the raw deflate stream, then four of checksum.
  const rows = await new Response(
    new Blob([png.slice(41 + 2, 41 + idatLength - 4)])
      .stream()
      .pipeThrough(new DecompressionStream('deflate-raw')),
  ).arrayBuffer();
  return {
    width,
    height,
    filter: new Uint8Array(rows)[0],
    first: [...new Uint8Array(rows).subarray(1, 5)],
  };
}

describe('pagePng', () => {
  it('writes the rows a PNG reader reads back, each under filter 0', async () => {
    const rgba = new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255]);
    const png = await pagePng({ width: 2, height: 1, rgba });
    expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(await readPng(png)).toEqual({ width: 2, height: 1, filter: 0, first: [255, 0, 0, 255] });
    expect(new TextDecoder().decode(png.subarray(-8, -4))).toBe('IEND');
  });
});

describe('previewPdfPage', () => {
  it('draws a page at the width asked, on white paper', async () => {
    const drawn = await previewPdfPage(engine, await textPdf(2), 2, 300);
    if (!drawn.ok) throw new Error(drawn.refusal);
    expect([drawn.width, drawn.pages]).toEqual([300, 2]);
    const read = await readPng(drawn.png);
    expect([read.width, read.height]).toEqual([drawn.width, drawn.height]);
    expect(read.first).toEqual([255, 255, 255, 255]);
  });

  it('holds the longer side to the most, whatever width is asked', async () => {
    const drawn = await previewPdfPage(engine, await textPdf(1), 1, 10_000);
    if (!drawn.ok) throw new Error(drawn.refusal);
    expect(Math.max(drawn.width, drawn.height)).toBeLessThanOrEqual(PDF_PREVIEW_MAX_PX);
  });

  it('refuses a page past the file, a protected file and one that does not open', async () => {
    expect(await previewPdfPage(engine, await textPdf(2), 3)).toEqual({
      ok: false,
      refusal: 'page_not_found',
      pages: 2,
    });
    const locked = await protectedPdf({ userPassword: 'secret', ownerPassword: 'owner' });
    expect(await previewPdfPage(engine, locked, 1)).toEqual({
      ok: false,
      refusal: 'pdf_protected',
    });
    const none = new Uint8Array(new TextEncoder().encode('not a PDF'));
    expect(await previewPdfPage(engine, none, 1)).toEqual({ ok: false, refusal: 'pdf_unreadable' });
  });
});
