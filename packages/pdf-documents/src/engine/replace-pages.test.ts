// organising-pages.md "In the file": A replaced page's content is the other page drawn as a form of its own, or the
// picture, fitted to the page; its annotations stay; its structure goes; a file or picture not to hand is lost, the
// page left as it was, and the bake refused by name. live-editing-and-storage.md "The layout": A replaced page.
import type { BlobKey } from '@livedoc/document';
import { PdfArray, PdfDict } from '@libpdf/core';
import { describe, expect, it } from 'vitest';
import type { PageBitmap } from '../engine-contract';
import { PdfLiveChanges } from '../live-changes';
import type { PageContent } from '../page-content';
import { pageReplaceChanges } from '../page-replace-changes';
import { PdfChange, PdfChangeset } from '../pdf-change';
import { PageOrder } from '../page-order';
import { PageSource } from '../page-source';
import { pngOf, rawPdf, readerWasm, stream } from '../testing/fixtures';
import { createPdfEngine } from './index';
import { withPagesWritten } from './pages-written';
import { openWriter } from './writer';

const FILE = 'f'.repeat(64) as BlobKey;
const PICTURE = 'e'.repeat(64) as BlobKey;
const RED = pngOf(4, 2, [255, 0, 0, 255]);

/** One A4-ish page saying "Mine", with the field "name" on it and a place in the structure. */
const target = () =>
  rawPdf([
    '<< /Type /Catalog /Pages 2 0 R /AcroForm << /Fields [4 0 R] >> >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 /MediaBox [0 0 400 500] >>',
    '<< /Type /Page /Parent 2 0 R /Contents 5 0 R /Resources << /Font << /F1 6 0 R >> >> /Annots [4 0 R] /StructParents 0 >>',
    '<< /Type /Annot /Subtype /Widget /FT /Tx /T (name) /Rect [72 300 272 320] /P 3 0 R >>',
    stream('', 'BT /F1 12 Tf 20 400 Td (Mine) Tj ET'),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]);

/** Two pages, the second saying "Theirs" in two content streams, a black square filling its sheet's middle. */
const other = () =>
  rawPdf([
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 /MediaBox [0 0 200 250] >>',
    '<< /Type /Page /Parent 2 0 R /Contents 5 0 R /Resources << /Font << /F1 8 0 R >> >> >>',
    '<< /Type /Page /Parent 2 0 R /Contents [6 0 R 7 0 R] /Resources << /Font << /F1 8 0 R >> >> >>',
    stream('', 'BT /F1 12 Tf 20 200 Td (First of theirs) Tj ET'),
    stream('', 'BT /F1 12 Tf 20 200 Td (Theirs) Tj ET'),
    stream('', '0 g 50 75 100 100 re f'),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]);

const BOX = [0, 0, 400, 500] as const;
const fromFile: PageContent = { file: FILE, index: 1, box: BOX, turn: 0 };
const fromPicture: PageContent = {
  picture: { key: PICTURE, type: 'png', width: 4, height: 2 },
  box: BOX,
  turn: 0,
};
const files = () =>
  new Map<string, Uint8Array>([
    [FILE, other()],
    [PICTURE, RED],
  ]);

/** The pixel at a place of the page, drawn at one pixel a point, from the bottom left. */
const pixelAt = (drawn: PageBitmap, x: number, y: number) => {
  const from = ((drawn.height - y) * drawn.width + x) * 4;
  return [drawn.rgba[from], drawn.rgba[from + 1], drawn.rgba[from + 2]];
};

async function written(replaced: ReadonlyMap<string, PageContent>, given = files()) {
  const logged: string[] = [];
  const out = await withPagesWritten(
    target(),
    null,
    () => ({ replaced: replaced as ReadonlyMap<`p:${number}`, PageContent> }),
    (line) => logged.push(line),
    given,
  );
  if (!out) throw new Error('the file was not written');
  const engine = await createPdfEngine({ wasm: readerWasm() });
  if (!(await engine.open(out.bytes)).ok) throw new Error('the written file did not open');
  return { out, engine, logged };
}

describe('writing replaced pages', () => {
  it('draws the other page fitted and centred, its field and annotations kept, its structure gone', async () => {
    const { out, engine, logged } = await written(new Map([['p:3', fromFile]]));
    expect(logged).toContain('[pdf] pages-replaced count=1 files=1 pictures=0 lost=0');
    const text = (await engine.pageText(0))?.text ?? '';
    expect(text).toContain('Theirs');
    expect(text).not.toContain('Mine');
    // 200 × 250 onto 400 × 500: scaled 2, the black square's middle at the page's middle.
    const drawn = (await engine.drawPage(0, 1))!;
    expect(pixelAt(drawn, 200, 250)).toEqual([0, 0, 0]);
    expect(pixelAt(drawn, 90, 250)).toEqual([255, 255, 255]);
    const pdf = (await openWriter(out.bytes, null))!;
    const page = pdf.getPages()[0]!.dict;
    expect(page.get('StructParents')).toBeUndefined();
    const annots = pdf.getObject(page.get('Annots') as never) ?? page.get('Annots');
    expect((annots as PdfArray).length).toBe(1);
    expect(page.get('Resources')).toBeInstanceOf(PdfDict);
  });

  it('draws a picture fitted to the page, as large as fits whole, its shape kept', async () => {
    const { engine, logged } = await written(new Map([['p:3', fromPicture]]));
    expect(logged).toContain('[pdf] pages-replaced count=1 files=0 pictures=1 lost=0');
    // 4 × 2 onto 400 × 500: 400 × 200, from 150 to 350 up.
    const drawn = (await engine.drawPage(0, 1))!;
    expect(pixelAt(drawn, 200, 250)).toEqual([255, 0, 0]);
    expect(pixelAt(drawn, 200, 100)).toEqual([255, 255, 255]);
    expect(pixelAt(drawn, 200, 400)).toEqual([255, 255, 255]);
  });

  it('leaves a page whose file is not to hand as it was, counted lost', async () => {
    const { engine, logged } = await written(new Map([['p:3', fromFile]]), new Map());
    expect(logged).toContain('[pdf] pages-replaced count=0 files=0 pictures=0 lost=1');
    expect((await engine.pageText(0))?.text).toContain('Mine');
  });
});

describe('replaced pages in the engine', () => {
  it('shows the replacement once its file is handed in, takes it back as it is undone, and bakes it', async () => {
    const engine = await createPdfEngine({ wasm: readerWasm() });
    const read = await engine.open(target());
    if (!read.ok) throw new Error('the fixture did not open');
    const names = read.pages.map(({ name }) => name);
    const doc = PdfLiveChanges.load();
    expect(PdfChangeset.apply(doc, pageReplaceChanges(doc, names[0]!, fromFile)).ok).toBe(true);
    const replaced = PdfLiveChanges.pageContents(doc);
    // Not to hand: shown as it was.
    expect(await engine.arrangePages(names, {}, { replaced })).not.toBeNull();
    expect((await engine.pageText(0))?.text).toContain('Mine');
    expect(await engine.arrangePages(names, {}, { replaced }, files())).not.toBeNull();
    expect((await engine.pageText(0))?.text).toContain('Theirs');
    expect(await engine.arrangePages(names, {}, { replaced: new Map() })).not.toBeNull();
    expect((await engine.pageText(0))?.text).toContain('Mine');

    const refused = await engine.bake(PdfLiveChanges.encode(doc));
    expect(refused).toMatchObject({ ok: false, refusal: 'pictures-unavailable' });
    const baked = await engine.bake(PdfLiveChanges.encode(doc), files());
    if (!baked.ok) throw new Error(`the bake was refused: ${baked.refusal}`);
    const check = await createPdfEngine({ wasm: readerWasm() });
    expect((await check.open(baked.bytes)).ok).toBe(true);
    expect((await check.pageText(0))?.text).toContain('Theirs');
  });
});

// organising-pages.md "Inserting": Insert ▸ From the clipboard's picture is a blank page of its size holding it.
describe('a blank page inserted holding a picture', () => {
  it('is written at its size, the picture filling it', async () => {
    const doc = PdfLiveChanges.load();
    const content: PageContent = { ...fromPicture, box: [0, 0, 300, 150] };
    PdfChangeset.apply(doc, [
      PdfChange.insertPage('n:clip', { rank: 'z', from: PageSource.blank(300, 150), content }),
    ]);
    const places = PdfLiveChanges.pagePlaces(doc);
    const logged: string[] = [];
    const out = await withPagesWritten(
      target(),
      null,
      (own) => ({
        inserted: PageOrder.inserted(own, places),
        replaced: PdfLiveChanges.pageContents(doc),
      }),
      (line) => logged.push(line),
      files(),
    );
    expect(logged).toContain('[pdf] pages-replaced count=1 files=0 pictures=1 lost=0');
    const engine = await createPdfEngine({ wasm: readerWasm() });
    expect((await engine.open(out!.bytes)).ok).toBe(true);
    const drawn = (await engine.drawPage(1, 1))!;
    expect([drawn.width, drawn.height]).toEqual([300, 150]);
    expect(pixelAt(drawn, 10, 10)).toEqual([255, 0, 0]);
    expect(pixelAt(drawn, 290, 140)).toEqual([255, 0, 0]);
  });
});
