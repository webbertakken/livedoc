// document-tools.md "A watermark", "A watermark in the file": a watermark is drawn into the pages it stands on as a
// pagination artifact naming it, at its opacity, behind or in front of the page's own content, kept in the catalog's
// page-piece dictionary beside the sets so it is found again; updated or taken out, it leaves every page; another
// program's are taken out by their marking, its headers and footers kept.
import { PDF, PdfArray, PdfRef, PdfStream } from '@libpdf/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { PdfEngine } from '../engine-contract';
import { HeaderFooter } from '../header-footer';
import { PdfLiveChanges } from '../live-changes';
import { PdfChange } from '../pdf-change';
import {
  FIXTURE_LINE,
  OTHER_FOOTER,
  OTHER_HEADER,
  OTHER_WATERMARK,
  markFaceFiles,
  otherHeadersPdf,
  readerWasm,
  textPdf,
} from '../testing/fixtures';
import { WATERMARK_OTHERS, Watermark, type WatermarkSet } from '../watermark';
import { createPdfEngine } from './index';
import { PdfReader, startReader } from './reader';

let engine: PdfEngine;
let reader: PdfReader;
const logged: string[] = [];

beforeAll(async () => {
  engine = await createPdfEngine({
    wasm: readerWasm(),
    faces: markFaceFiles,
    log: (line) => logged.push(line),
  });
  reader = new PdfReader(await startReader(readerWasm()));
});

afterAll(() => reader.close());

const draft = (over: Partial<WatermarkSet> = {}): WatermarkSet => ({
  ...Watermark.defaults('Arimo'),
  text: 'CONFIDENTIAL',
  turn: 0,
  added: Date.UTC(2026, 11, 20),
  ...over,
});

async function baked(stored: Uint8Array<ArrayBuffer>, ...changes: PdfChange[]) {
  expect((await engine.open(stored)).ok).toBe(true);
  const doc = PdfLiveChanges.load();
  for (const change of changes) expect(PdfChange.apply(doc, change)).toBeNull();
  const result = await engine.bake(PdfLiveChanges.encode(doc));
  if (!result.ok) throw new Error(`not baked: ${JSON.stringify(result)}`);
  return result.bytes;
}

const textsOf = (bytes: Uint8Array): string[] => {
  const opened = reader.open(bytes);
  if (!opened.ok) throw new Error('not opened');
  const texts = opened.pages.map((_, index) => reader.pageText(index)!.text);
  reader.close();
  return texts;
};

async function contentsOf(bytes: Uint8Array): Promise<string[]> {
  const pdf = await PDF.load(bytes);
  const resolve = (value: unknown) => (value instanceof PdfRef ? pdf.getObject(value) : value);
  return pdf.getPages().map((page) => {
    const contents = resolve(page.dict.get('Contents'));
    const list = contents instanceof PdfArray ? [...contents] : [contents];
    return list
      .map((each) => resolve(each))
      .filter((each): each is PdfStream => each instanceof PdfStream)
      .map((stream) => new TextDecoder('latin1').decode(stream.getDecodedData()))
      .join('\n');
  });
}

/** How many dark pixels the first page's middle band holds as the engine draws it, and the darkest one there. */
async function middleInk(): Promise<{ dark: number; darkest: number }> {
  const { rgba, width, height } = (await engine.drawPage(0, 1))!;
  let dark = 0;
  let darkest = 255;
  const middle = Math.round(height / 2);
  for (let y = middle - 30; y < middle + 30; y += 1)
    for (let x = 0; x < width; x += 1) {
      const red = rgba[(y * width + x) * 4]!;
      darkest = Math.min(darkest, red);
      if (red < 250) dark += 1;
    }
  return { dark, darkest };
}

describe('a watermark written', () => {
  it('draws its words on every page as a watermark artifact naming it, at its opacity', async () => {
    const bytes = await baked(await textPdf(2), PdfChange.watermark('w1', draft()));
    for (const text of textsOf(bytes)) expect(text).toContain('CONFIDENTIAL');
    for (const content of await contentsOf(bytes)) {
      expect(content).toMatch(/\/Subtype\s*\/Watermark/);
      expect(content).toMatch(/\/LiveDocSet\s*\(w1\)/);
      expect(content).not.toMatch(/\(Watermark\)/);
      expect(content).toMatch(/\/\w+ gs/);
    }
    expect(logged.some((line) => line.startsWith('[pdf] watermarks-written count=1 pages=2'))).toBe(
      true,
    );
  });

  it('is drawn before the page’s own content where behind, after it where in front', async () => {
    const front = (
      await contentsOf(await baked(await textPdf(1), PdfChange.watermark('w1', draft())))
    )[0]!;
    expect(front.indexOf('Watermark')).toBeGreaterThan(front.indexOf('BT'));
    const behind = (
      await contentsOf(
        await baked(await textPdf(1), PdfChange.watermark('w1', draft({ behind: true }))),
      )
    )[0]!;
    expect(behind.indexOf('Watermark')).toBeLessThan(behind.indexOf('BT'));
  });

  it('is kept beside the sets, found again as it opens, the sets kept too', async () => {
    const footer = {
      ...HeaderFooter.defaults('Arimo'),
      boxes: { footerCentre: 'Folio' },
      date: '2026-12-20',
      name: 'Report',
      title: '',
      added: 1,
    };
    const once = await baked(await textPdf(1), PdfChange.headerFooter('s1', footer));
    const bytes = await baked(once, PdfChange.watermark('w1', draft()));
    expect((await engine.open(bytes)).ok).toBe(true);
    expect([...((await engine.watermarks())?.sets ?? new Map())]).toEqual([['w1', draft()]]);
    expect([...((await engine.headerFooters())?.sets ?? new Map()).keys()]).toEqual(['s1']);
    expect(textsOf(bytes)[0]).toContain('Folio');
  });

  it('leaves every page once taken out, and the file keeps none', async () => {
    const once = await baked(await textPdf(2), PdfChange.watermark('w1', draft()));
    const removed = await baked(once, PdfChange.removeWatermark('w1', true));
    for (const text of textsOf(removed)) {
      expect(text).not.toContain('CONFIDENTIAL');
      expect(text).toContain(FIXTURE_LINE);
    }
    expect((await engine.open(removed)).ok).toBe(true);
    expect((await engine.watermarks())?.sets.size).toBe(0);
  });
});

describe('another program’s watermarks taken out', () => {
  it('leaves its headers and footers, drawn and written', async () => {
    const bytes = await baked(
      await otherHeadersPdf(2),
      PdfChange.removeWatermark(WATERMARK_OTHERS, true),
    );
    for (const text of textsOf(bytes)) {
      expect(text).not.toContain(OTHER_WATERMARK);
      expect(text).toContain(OTHER_HEADER);
      expect(text).toContain(OTHER_FOOTER);
    }
  });

  it('is drawn without at once', async () => {
    expect((await engine.open(await otherHeadersPdf(1))).ok).toBe(true);
    expect((await middleInk()).dark).toBeGreaterThan(0);
    await engine.showWatermarks([], [WATERMARK_OTHERS]);
    expect((await middleInk()).dark).toBe(0);
  });
});

describe('a watermark shown live', () => {
  it('draws faint at its opacity, and no more once taken away', async () => {
    expect((await engine.open(await textPdf(1))).ok).toBe(true);
    expect((await middleInk()).dark).toBe(0);
    await engine.showWatermarks([{ id: 'w1', set: draft({ opacity: 30 }) }], []);
    const faint = await middleInk();
    expect(faint.dark).toBeGreaterThan(0);
    // Black at 30% over white is no darker than about 70% white.
    expect(faint.darkest).toBeGreaterThan(150);
    await engine.showWatermarks([], []);
    expect((await middleInk()).dark).toBe(0);
  });
});
