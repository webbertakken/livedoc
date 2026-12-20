// document-tools.md "A background", "A background in the file": a background is drawn behind everything, the page's
// own content and every watermark behind it over it, at its opacity, as a colour filling the page or a picture's
// sheet; written as a background artifact naming it and kept beside the sets; taken out, it leaves every page; another
// program's is found by its marking and taken out.
import { blobKeyOf, type BlobKey } from '@livedoc/document';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  BACKGROUND_OTHERS,
  Background,
  type BackgroundColour,
  type BackgroundPlacing,
  type BackgroundSet,
} from '../background';
import type { PdfEngine } from '../engine-contract';
import { PdfLiveChanges } from '../live-changes';
import { PdfChange } from '../pdf-change';
import {
  FIXTURE_LINE,
  OTHER_BACKGROUND_GREY,
  markFaceFiles,
  otherBackgroundPdf,
  pageContentsOf,
  pngOf,
  readerWasm,
  textPdf,
} from '../testing/fixtures';
import { Watermark } from '../watermark';
import { createPdfEngine } from './index';
import { PdfReader, startReader } from './reader';

let engine: PdfEngine;
let reader: PdfReader;
type ColourSet = BackgroundColour & BackgroundPlacing;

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

const colour = (over: Partial<ColourSet> = {}): ColourSet => ({
  ...Background.defaults(),
  colour: '#3366cc',
  added: 1,
  ...over,
});

async function baked(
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

/** A pixel of the page as the engine draws it, by its share across and down: red, green, blue. */
async function pixelAt(across: number, down: number): Promise<[number, number, number]> {
  const { rgba, width, height } = (await engine.drawPage(0, 1))!;
  const at = (Math.round(height * down) * width + Math.round(width * across)) * 4;
  return [rgba[at]!, rgba[at + 1]!, rgba[at + 2]!];
}

/** The darkest red of the page's first line, which the page's own words draw over any background. */
async function lineInk(): Promise<number> {
  const { rgba, width } = (await engine.drawPage(0, 1))!;
  let darkest = 255;
  // textPdf's first line stands 72 points from the top, about 10 points high.
  for (let y = 62; y < 76; y += 1)
    for (let x = 72; x < 300; x += 1) darkest = Math.min(darkest, rgba[(y * width + x) * 4]!);
  return darkest;
}

describe('a background shown live', () => {
  it('fills the page with its colour behind the page’s own words, at its opacity', async () => {
    expect((await engine.open(await textPdf(1))).ok).toBe(true);
    await engine.showBackgrounds([{ id: 'b1', set: colour() }], []);
    expect(await pixelAt(0.5, 0.9)).toEqual([0x33, 0x66, 0xcc]);
    expect(await lineInk()).toBeLessThan(40);
    await engine.showBackgrounds([{ id: 'b1', set: colour({ opacity: 50 }) }], []);
    const [r] = await pixelAt(0.5, 0.9);
    expect(r).toBeGreaterThan(130);
    expect(r).toBeLessThan(160);
    await engine.showBackgrounds([], []);
    expect(await pixelAt(0.5, 0.9)).toEqual([255, 255, 255]);
  });

  it('draws a picture from its sheet, covering the page as its proportions let it', async () => {
    const red = new Uint8Array(pngOf(100, 100, [255, 0, 0, 255]));
    const key: BlobKey = await blobKeyOf(red);
    const { colour: _, ...placing } = colour();
    const picture: BackgroundSet = {
      ...placing,
      picture: { key, type: 'png', width: 100, height: 100 },
      name: 'red.png',
      scale: { percent: 100, relative: true },
    };
    expect((await engine.open(await textPdf(1))).ok).toBe(true);
    await engine.showBackgrounds([{ id: 'b1', set: picture }], [], new Map([[key, red]]));
    // Square on a tall page: across its whole width, white above and below.
    expect(await pixelAt(0.5, 0.5)).toEqual([255, 0, 0]);
    expect(await pixelAt(0.5, 0.05)).toEqual([255, 255, 255]);
  });
});

describe('a background written', () => {
  it('is drawn first on every page it stands on, kept in the file, and found again', async () => {
    const draft = {
      ...Watermark.defaults('Arimo'),
      text: 'DRAFT',
      behind: true as const,
      added: 2,
    };
    const bytes = await baked(
      await textPdf(2),
      new Map(),
      PdfChange.background('b1', colour()),
      PdfChange.watermark('w1', draft),
    );
    for (const content of await pageContentsOf(bytes)) {
      const background = content.indexOf('/Subtype /Background');
      expect(background).toBeGreaterThan(-1);
      expect(content).toMatch(/\/LiveDocSet\s*\(b1\)/);
      expect(background).toBeLessThan(content.indexOf('/Subtype /Watermark'));
    }
    expect(
      logged.some((line) => line.startsWith('[pdf] backgrounds-written count=1 pages=2')),
    ).toBe(true);
    expect((await engine.open(bytes)).ok).toBe(true);
    expect([...((await engine.backgrounds())?.sets ?? new Map())]).toEqual([['b1', colour()]]);
    expect(await pixelAt(0.5, 0.9)).toEqual([0x33, 0x66, 0xcc]);

    const removed = await baked(bytes, new Map(), PdfChange.removeBackground('b1', true));
    expect((await engine.open(removed)).ok).toBe(true);
    expect(await pixelAt(0.5, 0.9)).toEqual([255, 255, 255]);
    expect((await engine.backgrounds())?.sets.size).toBe(0);
  });
});

describe('another program’s background', () => {
  it('is found, drawn without at once, and written without, the page’s words kept', async () => {
    expect((await engine.open(await otherBackgroundPdf(1))).ok).toBe(true);
    expect(await engine.artifactsFound()).toEqual({ headers: 0, watermarks: 0, backgrounds: 1 });
    expect((await pixelAt(0.5, 0.9))[0]).toBe(OTHER_BACKGROUND_GREY);
    await engine.showBackgrounds([], [BACKGROUND_OTHERS]);
    expect(await pixelAt(0.5, 0.9)).toEqual([255, 255, 255]);
    const bytes = await baked(
      await otherBackgroundPdf(1),
      new Map(),
      PdfChange.removeBackground(BACKGROUND_OTHERS, true),
    );
    expect((await engine.open(bytes)).ok).toBe(true);
    expect(await pixelAt(0.5, 0.9)).toEqual([255, 255, 255]);
    expect(reader.open(bytes).ok).toBe(true);
    expect(reader.pageText(0)!.text).toContain(FIXTURE_LINE);
    reader.close();
  });
});
