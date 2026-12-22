// docs/specs/035-pdf-documents/document-tools.md "Shrinking the page to make room": a header and footer set written over
// the pages scaled for it, in one file, at its own size; and the preview, which draws the page so before it is written.
// And what is made of a page scaled after: its text is edited as any page's is.
import { beforeAll, describe, expect, it } from 'vitest';
import type { PageBitmap, PdfEngine } from '../engine-contract';
import { HeaderFooter, type HeaderFooterSet } from '../header-footer';
import { PdfLiveChanges } from '../live-changes';
import { PageScale } from '../page-scale';
import { PdfChange } from '../pdf-change';
import { TextBoxEntry } from '../text-box-entry';
import {
  FIXTURE_LINE,
  markFaceFiles,
  pageNamesOf,
  pageTextsOf,
  readerWasm,
  textPdf,
} from '../testing/fixtures';
import { createPdfEngine } from './index';

let engine: PdfEngine;
const logged: string[] = [];

beforeAll(async () => {
  engine = await createPdfEngine({
    wasm: readerWasm(),
    faces: markFaceFiles,
    log: (line) => logged.push(line),
  });
});

const set: HeaderFooterSet = {
  boxes: { headerLeft: 'Site report', footerCentre: 'Folio <<page>> / <<pages>>' },
  font: 'Arimo',
  size: 10,
  colour: '#000000',
  margins: [36, 36, 72, 72],
  pages: { from: 1, to: 1 },
  date: '2026-12-20',
  dateFormat: 'dd/mm/yyyy',
  name: 'Report',
  title: '',
  added: 1,
};
const LETTER = { box: [0, 0, 612, 792], turn: 0 } as const;
const room = HeaderFooter.room(set, LETTER, { page: 1, pages: 2 })!;

const updateOf = (change: PdfChange): Uint8Array => {
  const doc = PdfLiveChanges.load();
  expect(PdfChange.apply(doc, change)).toBeNull();
  return PdfLiveChanges.encode(doc);
};

/** The text box of page one that reads `words`: its height, its bottom left and the size its words are set in. */
async function lineOf(words: string) {
  const { boxes } = (await engine.pageTextBoxes(0))!;
  const box = boxes.find(({ text }) => text.includes(words));
  if (!box) throw new Error(`no box reads ${words}`);
  const [bottomLeft, , , topLeft] = box.corners;
  const middle = { x: bottomLeft.x + 2, y: (bottomLeft.y + topLeft.y) / 2 };
  const { size } = (await engine.textLookAt(0, middle))!;
  return { box, size, at: bottomLeft, height: topLeft.y - bottomLeft.y };
}

/** The largest part any channel differs by, over every pixel. */
const furthest = (one: PageBitmap, other: PageBitmap): number =>
  one.rgba.reduce((most, value, at) => Math.max(most, Math.abs(value - other.rgba[at]!)), 0);

describe('a set written over the page shrunk for it', () => {
  it('stands at its own size, over the content made smaller, on its pages alone', async () => {
    const stored = await textPdf(2);
    await engine.open(stored.slice());
    const before = await lineOf(FIXTURE_LINE);
    logged.length = 0;
    const written = (await engine.scalePages(
      stored,
      [{ page: 0, to: PageScale.shrunk(LETTER, room!) }],
      updateOf(PdfChange.headerFooter('s1', set)),
    ))!;
    expect(logged.join('\n')).toMatch(
      /\[pdf\] pages-scaled count=1 marks=0 patterns=0 places=0 ms=/,
    );
    const [one, two] = await pageTextsOf(written.bytes);
    expect(one).toContain('Site report');
    expect(one).toContain('Folio 1 / 2');
    expect(one).toContain(FIXTURE_LINE);
    expect(two).not.toContain('Folio');
    await engine.open(written.bytes.slice());
    // Found again as any set is, to be updated or removed.
    expect((await engine.headerFooters())?.sets.get('s1')).toEqual(set);
    // The words of the set are of its size, the page's are smaller by the scale.
    expect((await lineOf(FIXTURE_LINE)).height / before.height).toBeCloseTo(room!.scale, 3);
    expect((await lineOf('Site report')).size).toBeCloseTo(10, 3);
  });

  it('is previewed as it is written', async () => {
    const stored = await textPdf(2);
    await engine.open(stored.slice());
    await engine.showHeaderFooters([{ id: 'draft', set }], []);
    const preview = (await engine.drawShrunkPage(0, 2, 'draft', room!))!;
    const unshrunk = (await engine.drawPage(0, 2))!;
    const written = (await engine.scalePages(
      stored,
      [{ page: 0, to: PageScale.shrunk(LETTER, room!) }],
      updateOf(PdfChange.headerFooter('s1', set)),
    ))!;
    await engine.showHeaderFooters([], []);
    await engine.open(written.bytes.slice());
    const after = (await engine.drawPage(0, 2))!;
    // Within the half pixel the preview places the page to; the page as it was is nothing like it.
    const share = (one: PageBitmap, other: PageBitmap) =>
      one.rgba.reduce((sum, value, at) => sum + Math.abs(value - other.rgba[at]!), 0) /
      one.rgba.length;
    expect(share(preview, after)).toBeLessThan(share(unshrunk, after) / 4);
    expect(furthest(unshrunk, after)).toBeGreaterThan(200);
  });

  it('is written nowhere where the changes cannot be', async () => {
    await engine.open(await textPdf(1));
    logged.length = 0;
    const to = PageScale.shrunk(LETTER, room!);
    expect(
      await engine.scalePages(await textPdf(1), [{ page: 0, to }], new Uint8Array([9])),
    ).toBeNull();
    expect(await engine.scalePages(await textPdf(1), [{ page: 7, to }])).toBeNull();
    expect(logged).toEqual([
      '[pdf] pages-scale-failed reason=changes refusal=unreadable',
      '[pdf] pages-scale-failed reason=unwritten',
    ]);
  });
});

describe('a page scaled', () => {
  it('has its words typed in as any page’s, the rest of it as it was', async () => {
    const stored = await textPdf(1);
    await engine.open(stored.slice());
    const to = PageScale.fit(LETTER.box, [306, 396], 0)!;
    const scaled = (await engine.scalePages(stored, [{ page: 0, to }]))!.bytes;
    await engine.open(scaled.slice());
    const line = await lineOf(FIXTURE_LINE);
    const [page] = await pageNamesOf(scaled);
    const entry = TextBoxEntry.of(line.box.lines, [
      { text: 'Typed after', look: line.box.fragments[0]! },
    ]);
    const baked = await engine.bake(updateOf(PdfChange.editTextBox(page!, entry)));
    if (!baked.ok) throw new Error(`not baked: ${baked.refusal}`);
    const [text] = await pageTextsOf(baked.bytes);
    expect(text).toContain('Typed after');
    expect(text).not.toContain(FIXTURE_LINE);
    await engine.open(baked.bytes.slice());
    const typed = await lineOf('Typed after');
    expect(typed.size).toBeCloseTo(line.size, 2);
    expect(typed.at.x).toBeCloseTo(line.at.x, 0);
    expect(typed.at.y).toBeCloseTo(line.at.y, 0);
  });
});
