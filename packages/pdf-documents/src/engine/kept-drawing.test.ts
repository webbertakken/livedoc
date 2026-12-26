import { PDF, PdfArray, PdfDict, PdfName, PdfNumber } from '@libpdf/core';
import { beforeAll, describe, expect, it } from 'vitest';
import { ObjectName } from '../text-box-entry';
import type { ObjectEdited } from '../live-changes';
import { keptPdf, LOST_ANEW, SPOT } from '../testing/kept-drawing';
import {
  markFaceFiles,
  pageContentsOf,
  pageNamesOf,
  readerWasm,
  stream,
} from '../testing/fixtures';
import { applyRedactions } from './apply-redactions';
import { drawPage } from './draw-page';
import { keepDrawing } from './kept-drawing';
import { contentStreamsOf, joinedContent } from './page-content';
import { startReader } from './reader';
import { ReaderFile, type Pdfium } from './reader-file';
import { removeHidden } from './remove-hidden';
import { rewriteTextBoxes } from './text-rewrite';

// saving.md "A page written anew": a page the reader writes again for one change draws all else as it did, whatever the
// change was: an edit, a redaction applied, hidden text removed. Each drawing is one the reader loses by itself.

let pdfium: Pdfium;

beforeAll(async () => {
  pdfium = await startReader(readerWasm());
});

/** Where what must not change is drawn, in points from the page's lower left. */
const KEPT = { from: 95, to: 205 };

/** The pixels of a page of 300 points between `KEPT`'s bounds each way, at one a point. */
function keptPixels(bytes: Uint8Array, index = 0): number[] {
  const file = new ReaderFile(pdfium);
  file.drawIntent = null;
  try {
    expect(file.load(bytes, '')).toBe(true);
    file.count = pdfium.FPDF_GetPageCount(file.doc);
    const { rgba, width, height } = drawPage(file, index, 1)!;
    const pixels: number[] = [];
    for (let y = height - KEPT.to; y < height - KEPT.from; y += 1)
      for (let x = KEPT.from; x < KEPT.to; x += 1)
        pixels.push(...rgba.subarray((y * width + x) * 4, (y * width + x) * 4 + 3));
    return pixels;
  } finally {
    file.close();
  }
}

/** The most any channel of one picture lies from the other's. */
const apart = (a: readonly number[], b: readonly number[]): number =>
  a.reduce((most, channel, at) => Math.max(most, Math.abs(channel - b[at]!)), 0);

/** How far one picture lies from the other's on the whole, in channels. */
const apartOnTheWhole = (a: readonly number[], b: readonly number[]): number =>
  a.reduce((sum, channel, at) => sum + Math.abs(channel - b[at]!), 0) / a.length;

const isBlank = (pixels: readonly number[]): boolean => pixels.every((channel) => channel === 255);

/** The page's blue square moved, as an edit writes it. */
async function moved(stored: Uint8Array<ArrayBuffer>, more: Partial<ObjectEdited> = {}) {
  const [page] = await pageNamesOf(stored);
  const written = await rewriteTextBoxes(pdfium, stored, [], {
    password: null,
    faces: markFaceFiles,
    objects: [{ page: page!, object: ObjectName.of(0), place: { moveX: 5 }, ...more }],
  });
  if (!written || !('bytes' in written)) throw new Error(`not written: ${JSON.stringify(written)}`);
  return written.bytes;
}

/** A word beside the blue square redacted with a corner of it: the reader takes the word, so it writes the page anew. */
async function redacted(resources: string, content: string, objects?: readonly string[]) {
  const word = `q BT /Redacted 9 Tf 22 25 Td (word) Tj ET Q\n${content}`;
  const pdf = await PDF.load(keptPdf(resources, word, objects));
  const list = (numbers: readonly number[]) =>
    new PdfArray(numbers.map((number) => PdfNumber.of(number)));
  const mark = PdfDict.of({
    Type: PdfName.of('Annot'),
    Subtype: PdfName.of('Redact'),
    Rect: list([20, 20, 40, 40]),
    QuadPoints: list([20, 40, 40, 40, 20, 20, 40, 20]),
  });
  pdf.getPages()[0]!.dict.set('Annots', new PdfArray([pdf.register(mark)]));
  const applied = await applyRedactions(pdfium, await pdf.save(), null);
  if (!applied.ok) throw new Error(applied.why);
  expect((await pageContentsOf(applied.bytes))[0]).not.toContain('/Redacted');
  return applied.bytes;
}

/** Invisible words beside the blue square removed. */
async function withoutHidden(resources: string, content: string, objects?: readonly string[]) {
  const hidden = `q BT 3 Tr /Hidden 9 Tf 5 5 Td (hidden) Tj ET Q\n${content}`;
  const removed = await removeHidden(
    pdfium,
    keptPdf(resources, hidden, objects),
    { kinds: new Set(['hiddenText']), marks: 'remove', keepTitle: true },
    null,
  );
  if (!removed || typeof removed === 'string') throw new Error('not removed');
  expect((await pageContentsOf(removed.bytes))[0]).not.toContain('3 Tr');
  return removed.bytes;
}

describe.each(Object.entries(LOST_ANEW))('%s', (name, [resources, content, objects]) => {
  const stored = keptPdf(resources, content, objects);

  it('is kept as another object of its page is moved', async () => {
    const before = keptPixels(stored);
    expect(isBlank(before)).toBe(false);
    expect(apart(keptPixels(await moved(stored)), before)).toBeLessThanOrEqual(2);
  });

  it('is kept as a redaction is applied on its page', async () => {
    const written = keptPixels(await redacted(resources, content, objects));
    // What is clipped to words is seen through those words, whose edges the reader draws as type: a redaction could
    // not take one of them out of a clip.
    if (name.includes('clipped to'))
      expect(apartOnTheWhole(written, keptPixels(stored))).toBeLessThan(2);
    else expect(apart(written, keptPixels(stored))).toBeLessThanOrEqual(2);
  });

  it('is kept as hidden text is removed from its page', async () => {
    const written = await withoutHidden(resources, content, objects);
    expect(apart(keptPixels(written), keptPixels(stored))).toBeLessThanOrEqual(2);
  });
});

/** The colour that stands in for the first of the file's, as LiveDoc writes one. */
async function standInOf(stored: Uint8Array<ArrayBuffer>): Promise<string> {
  const { bytes } = await keepDrawing(stored, { password: null, anew: () => true });
  const [content] = await pageContentsOf(bytes);
  const [, channels] = /([\d.]+ [\d.]+ [\d.]+) rg 100 100/.exec(content!)!;
  const hex = (channel: string) =>
    Math.round(Number(channel) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${channels!.split(' ').map(hex).join('')}`;
}

describe('a page written anew', () => {
  const spot = (content: string, second = '') =>
    keptPdf(`<< /ColorSpace << /Brand ${SPOT} >> >>`, content, [], second);

  it('says each colour as the file did, in its own space', async () => {
    const written = await moved(spot('/Brand cs 0.7 scn 100 100 80 80 re f'));
    expect((await pageContentsOf(written))[0]).toContain('/Brand cs 0.7 scn');
    expect(Buffer.from(written).toString('latin1')).not.toContain('LiveDocHeld');
  });

  // The reader draws a space's first colour, which no operator says, as the colour before it: others draw it as it is.
  it('says a space set without a colour as the file did', async () => {
    const written = await moved(spot('/Brand cs 100 100 80 80 re f'));
    expect((await pageContentsOf(written))[0]).toMatch(/\/Brand cs [^s]*re f/);
  });

  it('moves a shape of a spot colour in that colour', async () => {
    const stored = keptPdf(
      `<< /ColorSpace << /Brand ${SPOT} >> >>`,
      '/Brand cs 1 scn 100 100 40 40 re f',
    );
    const written = await moved(stored, { object: ObjectName.of(1), place: { moveX: 40 } });
    expect((await pageContentsOf(written))[0]).toContain('/Brand cs 1 scn');
    const pixels = keptPixels(written);
    // The middle of where it now stands, 160 by 120.
    const at = ((KEPT.to - 1 - 120) * (KEPT.to - KEPT.from) + 160 - KEPT.from) * 3;
    expect(pixels.slice(at, at + 3)).toEqual([255, 128, 0]);
  });

  it('leaves out what a colour deleted from the page named', async () => {
    const written = await moved(spot('/Brand cs 1 scn 100 100 40 40 re f'), {
      object: ObjectName.of(1),
      place: null,
    });
    expect(Buffer.from(written).toString('latin1')).not.toContain('/Separation');
  });

  it('never takes a colour drawn on it for one of the file’s', async () => {
    const stored = spot('/Brand cs 1 scn 100 100 40 40 re f');
    const written = await moved(stored, { restyle: { fill: await standInOf(stored) } });
    const [content] = await pageContentsOf(written);
    expect(content!.match(/\/Brand cs/g)).toHaveLength(1);
  });

  it('keeps the default colour spaces another reader draws in', async () => {
    const stored = keptPdf('<< /ColorSpace << /DefaultRGB [/ICCBased 6 0 R] >> >>', '', [
      stream('/N 3 /Alternate /DeviceRGB', 'a profile'),
    ]);
    const pdf = await PDF.load(await moved(stored));
    const resolve = (ref: Parameters<PDF['getObject']>[0]) => pdf.getObject(ref);
    const spaces = pdf
      .getPages()[0]!
      .dict.getDict('Resources', resolve)!
      .getDict('ColorSpace', resolve)!;
    expect(spaces.has('DefaultRGB')).toBe(true);
  });

  it('leaves what another page’s form shares with it as it was', async () => {
    const stored = keptPdf(
      '<< /ExtGState 7 0 R >>',
      '',
      [
        stream(
          '/Type /XObject /Subtype /Form /BBox [0 0 300 300] /Resources << /ExtGState 7 0 R >>',
          '/G gs 1 0 0 rg 100 100 80 80 re f',
        ),
        '<< /G << /ca 0.3 >> >>',
        stream('', '/F Do'),
      ],
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] /Contents 8 0 R /Resources << /XObject << /F 6 0 R >> >> >>',
    );
    const before = keptPixels(stored, 1);
    expect(isBlank(before)).toBe(false);
    expect(keptPixels(await moved(stored), 1)).toEqual(before);
  });

  it('is written once more where the reader first met a font the file lacks', async () => {
    const stored = keptPdf('<< /Font << /T 6 0 R >> >>', 'BT /T 40 Tf 100 110 Td (Wave) Tj ET', [
      '<< /Type /Font /Subtype /Type1 /BaseFont /Unheard >>',
    ]);
    const [page] = await pageNamesOf(stored);
    const logged: string[] = [];
    const written = await rewriteTextBoxes(await startReader(readerWasm()), stored, [], {
      password: null,
      faces: null,
      objects: [{ page: page!, object: ObjectName.of(0), place: { moveX: 5 } }],
      log: (line) => logged.push(line),
    });
    expect(written).toHaveProperty('bytes');
    expect(logged).toContain('[pdf] edit-guard again page=1');
  });
});

describe('words removed as hidden that what follows is clipped to', () => {
  const OFF_THE_PAGE = 'q BT /T 48 Tf 7 Tr 400 400 Td (Secret) Tj ET 1 0 0 rg 100 100 80 80 re f Q';
  const stored = keptPdf(
    '<< /Font << /T << /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >> >> >>',
    OFF_THE_PAGE,
  );

  it('are kept in no mask: the page would show what they hid, so it is not written', async () => {
    const logged: string[] = [];
    const removed = await removeHidden(
      pdfium,
      stored,
      { kinds: new Set(['hiddenText']), marks: 'remove', keepTitle: true },
      null,
      { log: (line) => logged.push(line) },
    );
    expect(removed).toBeNull();
    expect(logged).toContain('[pdf] page-lost again');
  });
});

/** The first page's content, its streams joined. */
const contentOf = (pdf: PDF): string =>
  new TextDecoder().decode(joinedContent(contentStreamsOf(pdf, pdf.getPages()[0]!.dict))!);

describe('keepDrawing', () => {
  const all = { password: null, anew: () => true };

  it('answers the stored bytes themselves where the reader would lose nothing, or no page is written', async () => {
    const plain = keptPdf('<< >>', '1 0 0 rg 100 100 80 80 re f 10 M');
    const kept = await keepDrawing(plain, all);
    expect(kept.bytes).toBe(plain);
    expect(await kept.restored(plain)).toBe(plain);
    const [resources, content, objects] = LOST_ANEW['a spot colour']!;
    const spot = keptPdf(resources, content, objects);
    expect((await keepDrawing(spot, { ...all, anew: () => false })).bytes).toBe(spot);
  });

  it('leaves a file the writer cannot read as it is', async () => {
    const none = new Uint8Array([1, 2, 3]);
    expect((await keepDrawing(none, all)).bytes).toBe(none);
  });

  it('opens a protected file with its password', async () => {
    const [resources, content, objects] = LOST_ANEW['a spot colour']!;
    const plain = await PDF.load(keptPdf(resources, content, objects));
    plain.setProtection({ userPassword: 'open', ownerPassword: 'own' });
    const stored = (await plain.save()) as Uint8Array<ArrayBuffer>;
    const kept = await keepDrawing(stored, { ...all, password: 'open' });
    expect(kept.bytes).not.toBe(stored);
    const back = await PDF.load(await kept.restored(kept.bytes), { credentials: 'open' });
    expect(contentOf(back)).toMatch(/\/\w+ cs 0\.7 scn/);
  });

  it('refuses a written file that lacks a page whose colours are to be put back, or cannot be read', async () => {
    const [resources, content, objects] = LOST_ANEW['a spot colour']!;
    const kept = await keepDrawing(keptPdf(resources, content, objects), all);
    await expect(kept.restored(keptPdf(resources, content, objects))).rejects.toThrow(
      'was not written',
    );
    await expect(kept.restored(new Uint8Array([1]))).rejects.toThrow('cannot be read');
  });

  it('says how many pages it made ready, and how many had colours to put back', async () => {
    const logged: string[] = [];
    const [resources, content, objects] = LOST_ANEW['a spot colour']!;
    await keepDrawing(keptPdf(resources, content, objects), {
      ...all,
      log: (line) => logged.push(line),
    });
    expect(logged).toEqual(['[pdf] drawing-kept pages=1 colours=1']);
  });
});
