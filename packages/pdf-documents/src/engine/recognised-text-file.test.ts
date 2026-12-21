// scans.md "Writing it into the file": every bake writes a page's recognised words as invisible text over its picture,
// word for word in its box, in Helvetica; a character Helvetica cannot write is left out, and a download leaves them
// out unless asked.
import { beforeAll, describe, expect, it } from 'vitest';
import type { PdfEngine } from '../engine-contract';
import { PdfChange } from '../pdf-change';
import { PdfLiveChanges } from '../live-changes';
import type { PageName } from '../page-name';
import { RecognisedPage, type RecognisedWord } from '../recognised-page';
import { rawPdf, readerWasm, scansPdf } from '../testing/fixtures';
import { createPdfEngine } from './index';
import { openWriter } from './writer';
import { writeRecognisedText } from './recognised-text-file';

const logged: string[] = [];
let engine: PdfEngine;

beforeAll(async () => {
  engine = await createPdfEngine({ wasm: readerWasm(), log: (line) => logged.push(line) });
});

const word = (text: string, box: RecognisedWord['box'], line = false): RecognisedWord => ({
  text,
  box,
  confidence: 0.9,
  line,
});

const recognised = (words: readonly RecognisedWord[]) => RecognisedPage.of(words, ['eng'], 150)!;

/** The live changes holding each page's words, and what else is given. */
function changesOf(
  pages: ReadonlyMap<PageName, readonly RecognisedWord[]>,
  more: readonly PdfChange[] = [],
): Uint8Array {
  const doc = PdfLiveChanges.load();
  for (const [page, words] of pages)
    PdfChange.apply(doc, PdfChange.recognise(page, recognised(words)));
  for (const change of more) PdfChange.apply(doc, change);
  return PdfLiveChanges.encode(doc);
}

/** The bytes opened in an engine of their own: its pages' scans and texts. */
async function readBack(bytes: Uint8Array<ArrayBuffer>, pages: readonly number[]) {
  const reader = await createPdfEngine({ wasm: readerWasm() });
  expect((await reader.open(bytes.slice())).ok).toBe(true);
  const scans = await reader.pageScans(pages);
  const texts = await Promise.all(pages.map((page) => reader.pageText(page)));
  await reader.close();
  return { scans, texts: texts.map((text) => text?.text ?? null) };
}

/** A scan whose page takes its resources from the pages above it (ISO 32000-2, 7.7.3.4). */
const inheritingScanPdf = (): Uint8Array<ArrayBuffer> =>
  rawPdf([
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 /Resources << /XObject << /Scan 5 0 R >> >> >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R >>',
    '<< /Length 31 >>\nstream\nq 612 0 0 792 0 0 cm /Scan Do Q\nendstream',
    `<< /Type /XObject /Subtype /Image /Width 1275 /Height 1650 /ColorSpace /DeviceGray /BitsPerComponent 1 /Filter /ASCIIHexDecode /Length 321 >>\nstream\n${'f0'.repeat(160)}>\nendstream`,
  ]);

describe('a bake over recognised words', () => {
  it('writes them as invisible text over the picture, an addition, the page no longer waiting', async () => {
    const stored = scansPdf();
    expect((await engine.open(stored.slice())).ok).toBe(true);
    expect((await engine.pageScans([0]))[0]?.scan).toBe(true);
    logged.length = 0;
    const baked = await engine.bake(
      changesOf(
        new Map([
          [
            'p:3',
            [
              word('Scanned', [72, 700, 140, 714], true),
              word('words', [146, 700, 190, 714]),
              word('Résumé', [72, 680, 130, 694], true),
              word('日本', [136, 680, 160, 694]),
            ],
          ],
        ]),
      ),
    );
    if (!baked.ok) throw new Error(`the bake was refused: ${baked.refusal}`);
    expect(baked.kind).toBe('addition');
    expect(baked.bytes.subarray(0, stored.length)).toEqual(stored);
    const { scans, texts } = await readBack(baked.bytes, [0]);
    expect(scans[0]).toEqual({ scan: true, text: true, dpi: 150 });
    expect(texts[0]).toMatch(/Scanned words\s+Résumé/u);
    expect(texts[0]).not.toMatch(/日本|\?/u);
    expect(logged).toContain('[pdf] recognised-text-written pages=1 words=3 dropped=1');
  });

  it('keeps a page’s inherited resources, so its picture is drawn as before', async () => {
    expect((await engine.open(inheritingScanPdf())).ok).toBe(true);
    const baked = await engine.bake(
      changesOf(new Map([['p:3', [word('Kept', [72, 700, 110, 714], true)]]])),
    );
    if (!baked.ok) throw new Error(`the bake was refused: ${baked.refusal}`);
    const { scans, texts } = await readBack(baked.bytes, [0]);
    expect(scans[0]).toEqual({ scan: true, text: true, dpi: 150 });
    expect(texts[0]).toContain('Kept');
  });

  it('writes nothing of a page deleted', async () => {
    expect((await engine.open(scansPdf())).ok).toBe(true);
    logged.length = 0;
    const baked = await engine.bake(
      changesOf(
        new Map([
          ['p:3', [word('Gone', [72, 700, 110, 714], true)]],
          ['p:4', [word('Stays', [72, 700, 110, 714], true)]],
        ]),
        [PdfChange.deletePage('p:3', null, 'someone')!],
      ),
    );
    if (!baked.ok) throw new Error(`the bake was refused: ${baked.refusal}`);
    const { texts } = await readBack(baked.bytes, [0]);
    expect(texts[0]).toContain('Typed words');
    expect(texts[0]).toContain('Stays');
    expect(logged).toContain('[pdf] recognised-text-written pages=1 words=1 dropped=0');
  });
});

describe('a bake that leaves recognised words out', () => {
  it('hands out the stored file itself where they are the only change', async () => {
    const stored = scansPdf();
    expect((await engine.open(stored.slice())).ok).toBe(true);
    const baked = await engine.bake(
      changesOf(new Map([['p:3', [word('Scanned', [72, 700, 140, 714], true)]]])),
      new Map(),
      { recognised: false },
    );
    expect(baked).toMatchObject({ ok: true, kind: 'unchanged' });
    if (baked.ok) expect(baked.bytes).toEqual(stored);
  });

  it('writes every other change without them', async () => {
    expect((await engine.open(scansPdf())).ok).toBe(true);
    const baked = await engine.bake(
      changesOf(new Map([['p:3', [word('Scanned', [72, 700, 140, 714], true)]]]), [
        PdfChange.turnPage('p:4', null, 90)!,
      ]),
      new Map(),
      { recognised: false },
    );
    if (!baked.ok) throw new Error(`the bake was refused: ${baked.refusal}`);
    const { scans } = await readBack(baked.bytes, [0]);
    expect(scans[0]).toEqual({ scan: true, text: false, dpi: 150 });
  });
});

describe('the words’ font on a page', () => {
  it('is a font of its own, named apart from the page’s, on a page with no resources at all', async () => {
    const pdf = await openWriter(
      rawPdf([
        '<< /Type /Catalog /Pages 2 0 R >>',
        '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /LiveDocRecognised 5 0 R >> >> >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] >>',
        '<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>',
      ]),
      null,
    );
    const [first, second] = pdf!.getPages();
    const words = recognised([word('Two', [72, 700, 110, 714], true)]);
    const written = writeRecognisedText(
      pdf!,
      new Map([
        ['p:3', first!],
        ['p:4', second!],
      ]),
      new Map([
        ['p:3', words],
        ['p:4', words],
        ['p:9', words],
      ]),
    );
    expect(written).toEqual({ pages: 2, words: 2, dropped: 0 });
    const fontsOf = (page: typeof first) =>
      [...(page!.dict.getDict('Resources')!.getDict('Font') ?? [])].map(([name]) => name.value);
    expect(fontsOf(first)).toEqual(['LiveDocRecognised', 'LiveDocRecognised1']);
    expect(fontsOf(second)).toEqual(['LiveDocRecognised']);
  });

  it('writes nothing on a page whose words have no box', async () => {
    const pdf = await openWriter(scansPdf(), null);
    const [page] = pdf!.getPages();
    const contents = page!.dict.get('Contents');
    const written = writeRecognisedText(
      pdf!,
      new Map([['p:3', page!]]),
      new Map([['p:3', recognised([word('Flat', [72, 700, 72, 714], true)])]]),
    );
    expect(written).toEqual({ pages: 0, words: 0, dropped: 1 });
    expect(page!.dict.get('Contents')).toBe(contents);
  });
});
