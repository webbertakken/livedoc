import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import type { PdfEngine } from '../engine-contract';
import { PDF, PdfNumber, type PdfDict } from '@libpdf/core';
import { PDF_MAX_PAGE_POINTS, PDF_PROPERTY_MAX_CHARS } from '../limits';
import { readerWasm } from '../testing/fixtures';
import { createPdfEngine } from './index';
import { readInfoEntry } from './info-entries';
import { rgbOverWhite, writePicturePages, type PicturePage } from './picture-pages';

let engine: PdfEngine;

beforeAll(async () => {
  engine = await createPdfEngine({ wasm: readerWasm() });
});

/** A picture of one colour. */
const plain = (
  width: number,
  height: number,
  [r, g, b]: readonly [number, number, number],
  page: { pageWidth: number; pageHeight: number },
): PicturePage => ({
  width,
  height,
  rgb: Uint8Array.from({ length: width * height * 3 }, (_, at) => [r, g, b][at % 3]!),
  ...page,
});

const written = async (pages: readonly PicturePage[]) => {
  const result = await writePicturePages(pages, {
    title: 'Quarterly plan',
    at: new Date(Date.UTC(2026, 10, 22)),
  });
  if (!result.ok) throw new Error(result.refusal);
  return result.bytes;
};

// files-print-and-sync.md "One writer": every kind's Download as PDF is written by the repository's one PDF writer.
describe('pages of pictures written as a PDF', () => {
  it('writes a page a picture, each the size in points it was given, its picture across the whole of it', async () => {
    const bytes = await written([
      plain(4, 2, [255, 0, 0], { pageWidth: 400, pageHeight: 200 }),
      plain(3, 3, [0, 0, 255], { pageWidth: 150.5, pageHeight: 300 }),
    ]);
    const opened = await engine.open(bytes);
    if (!opened.ok) throw new Error('the written file did not open');
    expect(opened.pages.map((page) => [page.width, page.height])).toEqual([
      [400, 200],
      [150.5, 300],
    ]);
    const first = (await engine.drawPage(0, 0.1))!;
    for (const at of [0, first.rgba.length - 4])
      expect([...first.rgba.slice(at, at + 4)]).toEqual([255, 0, 0, 255]);
    const second = (await engine.drawPage(1, 0.1))!;
    expect([...second.rgba.slice(0, 4)]).toEqual([0, 0, 255, 255]);
  });

  it('keeps every pixel as it was given: a picture is packed, never re-encoded', async () => {
    const rgb = Uint8Array.from({ length: 16 * 16 * 3 }, (_, at) => (at * 7) % 256);
    const bytes = await written([{ width: 16, height: 16, rgb, pageWidth: 16, pageHeight: 16 }]);
    await engine.open(bytes);
    const drawn = (await engine.drawPage(0, 1))!;
    const seen = Array.from({ length: 16 * 16 * 3 }, (_, at) => {
      const pixel = Math.floor(at / 3);
      return drawn.rgba[pixel * 4 + (at % 3)];
    });
    expect(seen).toEqual([...rgb]);
  });

  it('says its title, that LiveDoc made it and when, and names no author', async () => {
    const opened = await engine.open(
      await written([plain(1, 1, [0, 0, 0], { pageWidth: 10, pageHeight: 10 })]),
    );
    expect(opened.ok && opened.document.properties).toEqual({
      title: 'Quarterly plan',
      author: '',
      subject: '',
      keywords: '',
      creator: 'LiveDoc',
      producer: 'LiveDoc',
      created: 'D:20261122000000Z',
      modified: 'D:20261122000000Z',
    });
    // A file given no title has none, and never the writer's placeholder.
    const untitled = await writePicturePages([
      plain(1, 1, [0, 0, 0], { pageWidth: 10, pageHeight: 10 }),
    ]);
    const read = await engine.open(untitled.ok ? untitled.bytes : new Uint8Array());
    expect(read.ok && read.document.properties.title).toBe('');
  });

  it('says the subject it is given, within a property’s length', async () => {
    const kept = await writePicturePages(
      [plain(1, 1, [0, 0, 0], { pageWidth: 10, pageHeight: 10 })],
      {
        subject: `Made from Plan (https://docs.example/document/d1)${'x'.repeat(PDF_PROPERTY_MAX_CHARS)}`,
      },
    );
    const read = await engine.open(kept.ok ? kept.bytes : new Uint8Array());
    const subject = read.ok ? read.document.properties.subject : '';
    expect(subject.startsWith('Made from Plan (https://docs.example/document/d1)')).toBe(true);
    expect(subject).toHaveLength(PDF_PROPERTY_MAX_CHARS);
  });

  it('refuses by name what is no PDF: no page, a picture that is not its size, a page out of bounds', async () => {
    const page = { pageWidth: 10, pageHeight: 10 };
    expect(await writePicturePages([])).toEqual({ ok: false, refusal: 'no_pages' });
    for (const picture of [
      { ...plain(2, 2, [0, 0, 0], page), rgb: new Uint8Array(11) },
      { ...plain(2, 2, [0, 0, 0], page), width: 0 },
      { ...plain(2, 2, [0, 0, 0], page), height: 1.5 },
    ])
      expect(await writePicturePages([picture])).toEqual({ ok: false, refusal: 'picture_size' });
    for (const size of [
      { pageWidth: 0, pageHeight: 10 },
      { pageWidth: 10, pageHeight: PDF_MAX_PAGE_POINTS + 1 },
      { pageWidth: Number.NaN, pageHeight: 10 },
    ])
      expect(await writePicturePages([plain(1, 1, [0, 0, 0], size)])).toEqual({
        ok: false,
        refusal: 'page_size',
      });
  });

  it('passes qpdf’s check', async ({ skip }) => {
    try {
      execFileSync('qpdf', ['--version'], { stdio: 'ignore' });
    } catch {
      skip('qpdf is not installed here; CI’s Office files job runs it');
    }
    const file = join(mkdtempSync(join(tmpdir(), 'pdf-pictures-')), 'pictures.pdf');
    writeFileSync(
      file,
      await written([
        plain(4, 2, [255, 0, 0], { pageWidth: 400, pageHeight: 200 }),
        plain(3, 3, [0, 0, 255], { pageWidth: 150, pageHeight: 300 }),
      ]),
    );
    expect(() => execFileSync('qpdf', ['--check', file], { stdio: 'pipe' })).not.toThrow();
  });
});

// remarkable-import.md "Notes on a board": a sent board names where it came from in its document information.
describe('entries of its own in the document information', () => {
  const page = plain(1, 1, [0, 0, 0], { pageWidth: 10, pageHeight: 10 });

  it('writes each entry it is given, which reads back by name', async () => {
    const result = await writePicturePages([page], {
      info: { LiveDocBoard: '{"v":1}', Other2: 'é and ✓' },
    });
    if (!result.ok) throw new Error(result.refusal);
    expect(await readInfoEntry(result.bytes, 'LiveDocBoard')).toBe('{"v":1}');
    expect(await readInfoEntry(result.bytes, 'Other2')).toBe('é and ✓');
    expect(await readInfoEntry(result.bytes, 'Missing')).toBeNull();
    // Its standard entries are still its own.
    const opened = await engine.open(result.bytes);
    expect(opened.ok && opened.document.properties.producer).toBe('LiveDoc');
  });

  it('refuses a name that is no plain name, a standard one, and a value past the cap', async () => {
    const refused: Record<string, string>[] = [
      { '': 'x' },
      { '1st': 'x' },
      { 'Live Doc': 'x' },
      { [`A${'b'.repeat(64)}`]: 'x' },
      { Title: 'x' },
      { ModDate: 'x' },
      { LiveDocBoard: 'x'.repeat(PDF_PROPERTY_MAX_CHARS + 1) },
    ];
    for (const info of refused)
      expect(await writePicturePages([page], { info })).toEqual({
        ok: false,
        refusal: 'info_entry',
      });
  });

  it('reads nothing from what is no PDF, or a PDF with no document information', async () => {
    expect(await readInfoEntry(new TextEncoder().encode('not a pdf'), 'LiveDocBoard')).toBeNull();
    const bare = PDF.create();
    bare.addPage({ width: 10, height: 10 });
    bare.context.info.trailer.delete('Info');
    expect(await readInfoEntry(await bare.save(), 'LiveDocBoard')).toBeNull();
    // Information that is no dictionary is none.
    const odd = PDF.create();
    odd.addPage({ width: 10, height: 10 });
    odd.context.info.trailer.set('Info', odd.register(PdfNumber.of(1)));
    expect(await readInfoEntry(await odd.save(), 'LiveDocBoard')).toBeNull();
  });

  it('reads an entry that is not text as none', async () => {
    const odd = PDF.create();
    odd.addPage({ width: 10, height: 10 });
    odd.setTitle('x');
    const info = odd.getObject(odd.context.info.trailer.getRef('Info')!) as PdfDict;
    info.set('LiveDocBoard', PdfNumber.of(7));
    expect(await readInfoEntry(await odd.save(), 'LiveDocBoard')).toBeNull();
  });
});

describe('a picture with see-through pixels, made opaque', () => {
  it('lays each pixel over white, dropping its alpha', () => {
    const rgba = Uint8Array.from([10, 20, 30, 255, 0, 0, 0, 0, 0, 0, 0, 128]);
    expect([...rgbOverWhite(rgba)]).toEqual([10, 20, 30, 255, 255, 255, 127, 127, 127]);
  });
});
