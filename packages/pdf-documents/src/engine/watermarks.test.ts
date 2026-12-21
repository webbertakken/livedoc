// document-tools.md "A watermark", "A watermark in the file": a watermark is drawn into the pages it stands on as a
// pagination artifact naming it, at its opacity, behind or in front of the page's own content, kept in the catalog's
// page-piece dictionary beside the sets so it is found again; updated or taken out, it leaves every page; another
// program's are taken out by their marking, its headers and footers kept.
import { PDF, PdfArray, PdfDict, PdfName, PdfRef } from '@libpdf/core';
import { blobKeyOf, type BlobKey } from '@livedoc/document';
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
  pageContentsOf,
  pngOf,
  readerWasm,
  textPdf,
} from '../testing/fixtures';
import {
  WATERMARK_OTHERS,
  Watermark,
  type WatermarkSet,
  type WatermarkTextSet,
} from '../watermark';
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

const draft = (over: Partial<WatermarkTextSet> = {}): WatermarkTextSet => ({
  ...Watermark.defaults('Arimo'),
  text: 'CONFIDENTIAL',
  turn: 0,
  added: Date.UTC(2026, 11, 20),
  ...over,
});

async function baked(stored: Uint8Array<ArrayBuffer>, ...changes: PdfChange[]) {
  return bakedWith(stored, new Map(), ...changes);
}

async function bakedWith(
  stored: Uint8Array<ArrayBuffer>,
  sources: ReadonlyMap<string, Uint8Array>,
  ...changes: PdfChange[]
) {
  expect((await engine.open(stored)).ok).toBe(true);
  const doc = PdfLiveChanges.load();
  for (const change of changes) expect(PdfChange.apply(doc, change)).toBeNull();
  const result = await engine.bake(PdfLiveChanges.encode(doc), sources);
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
    for (const content of await pageContentsOf(bytes)) {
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
      await pageContentsOf(await baked(await textPdf(1), PdfChange.watermark('w1', draft())))
    )[0]!;
    expect(front.indexOf('Watermark')).toBeGreaterThan(front.indexOf('BT'));
    const behind = (
      await pageContentsOf(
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

  it('is written again in new words once updated, in LiveDoc’s faces, never the font the old words brought', async () => {
    const once = await baked(await textPdf(1), PdfChange.watermark('w1', draft()));
    const updated = await baked(once, PdfChange.watermark('w1', draft({ text: 'OTHER' })));
    expect(textsOf(updated)[0]).toContain('OTHER');
    expect(textsOf(updated)[0]).not.toContain('CONFIDENTIAL');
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

describe('a watermark shown only when printing, or only on screen', () => {
  /** Ink in the page's middle band, drawn for the screen or as it prints. */
  async function inkFor(look: 'paper' | 'print'): Promise<number> {
    const { rgba, width, height } = (await engine.drawPage(0, 1, 0, [], look))!;
    let dark = 0;
    const middle = Math.round(height / 2);
    for (let y = middle - 30; y < middle + 30; y += 1)
      for (let x = 0; x < width; x += 1) if (rgba[(y * width + x) * 4]! < 250) dark += 1;
    return dark;
  }

  it('is drawn live for that alone', async () => {
    expect((await engine.open(await textPdf(1))).ok).toBe(true);
    await engine.showWatermarks([{ id: 'w1', set: draft({ screen: false }) }], []);
    expect(await inkFor('paper')).toBe(0);
    expect(await inkFor('print')).toBeGreaterThan(0);
    await engine.showWatermarks([{ id: 'w1', set: draft({ print: false }) }], []);
    expect(await inkFor('paper')).toBeGreaterThan(0);
    expect(await inkFor('print')).toBe(0);
  });

  it('is written in a group of its own that readers show as its ticks say, the file’s layers kept', async () => {
    const bytes = await baked(
      await textPdf(1),
      PdfChange.watermark('w1', draft({ screen: false })),
    );
    const content = (await pageContentsOf(bytes))[0]!;
    expect(content).toMatch(/\/OC\s*\/LdWm0\s*BDC\s*\/Artifact/);
    const pdf = await PDF.load(bytes);
    const resolve = (value: unknown) => (value instanceof PdfRef ? pdf.getObject(value) : value);
    const properties = resolve(pdf.getCatalog().get('OCProperties')) as PdfDict;
    const groups = (resolve(properties.get('OCGs')) as PdfArray).toArray();
    expect(groups).toHaveLength(1);
    const group = resolve(groups[0]) as PdfDict;
    const usage = resolve(group.get('Usage')) as PdfDict;
    expect(((resolve(usage.get('View')) as PdfDict).get('ViewState') as PdfName).value).toBe('OFF');
    expect(((resolve(usage.get('Print')) as PdfDict).get('PrintState') as PdfName).value).toBe(
      'ON',
    );
    expect(logged.some((line) => line.endsWith('layered=1'))).toBe(true);
    // Opened again: not on screen, and in a print.
    expect((await engine.open(bytes)).ok).toBe(true);
    expect(await inkFor('paper')).toBe(0);
    expect(await inkFor('print')).toBeGreaterThan(0);
    // Shown everywhere again, its group goes.
    const both = await baked(bytes, PdfChange.watermark('w1', draft()));
    expect((await PDF.load(both)).getCatalog().get('OCProperties')).toBeUndefined();
  });
});

describe('a text watermark relative to the page', () => {
  /** The leftmost and rightmost inked column of the page's middle band. */
  async function inkSpan(): Promise<number> {
    const { rgba, width, height } = (await engine.drawPage(0, 1))!;
    let left = width;
    let right = -1;
    const middle = Math.round(height / 2);
    for (let y = middle - 40; y < middle + 40; y += 1)
      for (let x = 0; x < width; x += 1)
        if (rgba[(y * width + x) * 4]! < 200) {
          left = Math.min(left, x);
          right = Math.max(right, x);
        }
    return right - left;
  }

  it('spans its share of the page’s width', async () => {
    expect((await engine.open(await textPdf(1))).ok).toBe(true);
    const words = draft({ text: 'DRAFT', size: 12, opacity: 100 });
    await engine.showWatermarks([{ id: 'w1', set: words }], []);
    const own = await inkSpan();
    await engine.showWatermarks(
      [{ id: 'w1', set: { ...words, scale: { percent: 80, relative: true } } }],
      [],
    );
    const fitted = await inkSpan();
    // textPdf's page is 612 wide: 80% is about 490 points, far past the words at 12; their ink a little within
    // their advances.
    expect(fitted).toBeGreaterThan(own * 5);
    expect(fitted).toBeGreaterThan(420);
    expect(fitted).toBeLessThan(500);
  });
});

describe('a picture or page watermark', () => {
  // A red picture 200 by 100 pixels: 150 by 75 points at its own size.
  const red = new Uint8Array(pngOf(200, 100, [255, 0, 0, 255]));
  let redKey: BlobKey;
  let pageFile: Uint8Array<ArrayBuffer>;
  let pageKey: BlobKey;

  beforeAll(async () => {
    redKey = await blobKeyOf(red);
    pageFile = await otherHeadersPdf(2);
    pageKey = await blobKeyOf(pageFile);
  });

  const placing = (over: Partial<WatermarkSet> = {}) => {
    const { text: _, font: __, size: ___, colour: ____, ...rest } = draft();
    return { ...rest, ...over };
  };
  const picture = (over: Partial<WatermarkSet> = {}): WatermarkSet => ({
    ...placing(over),
    picture: { key: redKey, type: 'png', width: 200, height: 100 },
    name: 'red.png',
    scale: { percent: 100 },
    ...over,
  });
  const page = (over: Partial<WatermarkSet> = {}): WatermarkSet => ({
    ...placing(over),
    file: pageKey,
    index: 1,
    name: 'other.pdf',
    scale: { percent: 100 },
    ...over,
  });

  /** The page's middle pixel as the engine draws it: red, green, blue. */
  async function middlePixel(): Promise<[number, number, number]> {
    const { rgba, width, height } = (await engine.drawPage(0, 1))!;
    const at = (Math.round(height / 2) * width + Math.round(width / 2)) * 4;
    return [rgba[at]!, rgba[at + 1]!, rgba[at + 2]!];
  }

  it('draws a picture at its opacity, live, and nothing where its file is not handed in', async () => {
    expect((await engine.open(await textPdf(1))).ok).toBe(true);
    logged.length = 0;
    await engine.showWatermarks([{ id: 'w1', set: picture({ opacity: 50 }) }], []);
    expect(await middlePixel()).toEqual([255, 255, 255]);
    expect(logged).toContain('[pdf] watermark-sources-missing count=1');
    await engine.showWatermarks(
      [{ id: 'w1', set: picture({ opacity: 50 }) }],
      [],
      new Map([[redKey, red]]),
    );
    const [r, g, b] = await middlePixel();
    expect(r).toBe(255);
    // Half red over white.
    expect(g).toBeGreaterThan(110);
    expect(g).toBeLessThan(145);
    expect(b).toBe(g);
  });

  it('draws another PDF’s page as its file shows it, its words in the page', async () => {
    expect((await engine.open(await textPdf(1))).ok).toBe(true);
    await engine.showWatermarks(
      [{ id: 'w1', set: page({ opacity: 100 }) }],
      [],
      new Map([[pageKey, pageFile]]),
    );
    // The other file's page 2 is the same size, drawn over the whole page: its middle watermark is inked.
    expect((await middleInk()).dark).toBeGreaterThan(0);
  });

  it('says a page its file does not hold, and draws nothing', async () => {
    expect((await engine.open(await textPdf(1))).ok).toBe(true);
    logged.length = 0;
    await engine.showWatermarks(
      [{ id: 'w1', set: page({ index: 7 }) }],
      [],
      new Map([[pageKey, pageFile]]),
    );
    expect(await middlePixel()).toEqual([255, 255, 255]);
    expect(logged).toContain('[pdf] watermark-source-refused reason=no-page');
  });

  it('is written once as a form every page draws, in its artifact, its opacity inside', async () => {
    const bytes = await bakedWith(
      await textPdf(3),
      new Map([[redKey, red]]),
      PdfChange.watermark('w1', picture({ opacity: 40 })),
    );
    const pdf = await PDF.load(bytes);
    const resolve = (value: unknown) => (value instanceof PdfRef ? pdf.getObject(value) : value);
    const forms = new Set<number>();
    for (const each of pdf.getPages()) {
      const resources = resolve(each.dict.get('Resources')) as PdfDict;
      const objects = resolve(resources.get('XObject')) as PdfDict;
      for (const [, ref] of objects) if (ref instanceof PdfRef) forms.add(ref.objectNumber);
    }
    expect(forms.size).toBe(1);
    for (const content of await pageContentsOf(bytes)) {
      expect(content).toMatch(/\/Subtype\s*\/Watermark/);
      expect(content).toMatch(/\/LiveDocSet\s*\(w1\)[^]*Do/);
    }
    expect((await engine.open(bytes)).ok).toBe(true);
    expect([...((await engine.watermarks())?.sets ?? new Map())]).toEqual([
      ['w1', picture({ opacity: 40 })],
    ]);
    const [, g] = await middlePixel();
    expect(g).toBeGreaterThan(140);
    expect(g).toBeLessThan(170);
  });

  it('stops a bake whose picture is not handed in', async () => {
    expect((await engine.open(await textPdf(1))).ok).toBe(true);
    const doc = PdfLiveChanges.load();
    expect(PdfChange.apply(doc, PdfChange.watermark('w1', picture()))).toBeNull();
    expect(await engine.bake(PdfLiveChanges.encode(doc), new Map())).toEqual({
      ok: false,
      refusal: 'pictures-unavailable',
    });
  });

  it('stands among the others in the order added, behind or in front', async () => {
    const bytes = await bakedWith(
      await textPdf(1),
      new Map([[pageKey, pageFile]]),
      PdfChange.watermark('w1', page({ behind: true, added: 1 })),
      PdfChange.watermark('w2', draft({ behind: true, added: 2 })),
    );
    const content = (await pageContentsOf(bytes))[0]!;
    const first = content.indexOf('(w1)');
    const second = content.indexOf('(w2)');
    expect(first).toBeGreaterThan(-1);
    expect(first).toBeLessThan(second);
    // The page's own line, "The…", drawn after both.
    expect(second).toBeLessThan(content.indexOf('<546865'));
  });
});
