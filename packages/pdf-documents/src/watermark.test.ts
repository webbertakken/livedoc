// docs/specs/035-pdf-documents/document-tools.md "A watermark", "A watermark in the file".
import { describe, expect, it } from 'vitest';
import type { BlobKey } from '@livedoc/document';
import { PDF_TEXT_ASCENT_EM, PDF_TEXT_DESCENT_EM } from './box-layout';
import {
  PDF_WATERMARK_DEFAULT_OPACITY,
  PDF_WATERMARK_DEFAULT_SCALE,
  PDF_WATERMARK_MAX_FITTED_SIZE_PT,
  PDF_WATERMARK_MAX_NAME_CHARS,
  PDF_WATERMARK_MAX_SCALE,
  PDF_WATERMARK_DEFAULT_SIZE_PT,
  PDF_WATERMARK_MAX_CHARS,
  PDF_WATERMARK_MAX_OFFSET_PT,
  PDF_WATERMARK_MAX_SIZE_PT,
} from './limits';
import { pdfDigest } from './digest';
import { PdfLiveChanges } from './live-changes';
import { PdfChange } from './pdf-change';
import { PDF_TEXT_SINGLE_LEADING } from './text-box-shape';
import {
  WATERMARK_OTHERS,
  Watermark,
  type WatermarkEntry,
  type WatermarkTextSet,
} from './watermark';

const KEY = 'a'.repeat(64) as BlobKey;

const set = (over: Partial<WatermarkTextSet> = {}): WatermarkTextSet => ({
  ...Watermark.defaults('Arimo'),
  text: 'DRAFT',
  added: 1,
  ...over,
});

describe('Watermark.parse', () => {
  it('reads a watermark within its limits', () => {
    expect(Watermark.parse(set())).toEqual(set());
    expect(Watermark.parse(set({ behind: true, offset: [-10, 20.5] }))).toEqual(
      set({ behind: true, offset: [-10, 20.5] }),
    );
  });

  it('reads none outside its limits or malformed', () => {
    const bad: Record<string, unknown>[] = [
      { text: '' },
      { text: '   ' },
      { text: 'x'.repeat(PDF_WATERMARK_MAX_CHARS + 1) },
      { size: PDF_WATERMARK_MAX_SIZE_PT + 1 },
      { colour: 'red' },
      { turn: 181 },
      { turn: 4.5 },
      { opacity: 101 },
      { opacity: 50.5 },
      { offset: [0] },
      { offset: [PDF_WATERMARK_MAX_OFFSET_PT + 1, 0] },
      { behind: false },
      { pages: { only: 'third' } },
      { font: 'Comic Sans' },
      { added: -1 },
    ];
    for (const over of bad) expect(Watermark.parse({ ...set(), ...over })).toBeNull();
    expect(Watermark.parse('DRAFT')).toBeNull();
  });

  it('reads a picture or a page of a PDF as its source, with its name and scale', () => {
    const { text: _, font: __, size: ___, colour: ____, ...placing } = set();
    const picture = {
      ...placing,
      picture: { key: KEY, type: 'png', width: 40, height: 20 },
      name: 'logo.png',
      scale: { percent: 50, relative: true },
    } as const;
    const page = {
      ...placing,
      file: KEY,
      index: 2,
      name: 'letterhead.pdf',
      scale: { percent: 100 },
    };
    expect(Watermark.parse(picture)).toEqual(picture);
    expect(Watermark.parse(page)).toEqual(page);
    expect(Watermark.named(Watermark.parse(page)!)).toBe('letterhead.pdf, page 3');
    expect(Watermark.named(Watermark.parse(picture)!)).toBe('logo.png');
    expect(Watermark.blobOf(Watermark.parse(page)!)).toBe(KEY);
    expect(Watermark.blobOf(set())).toBeNull();
    expect(Watermark.sheetOf(set())).toBeNull();
    const bad: Record<string, unknown>[] = [
      { ...picture, text: 'DRAFT' },
      { ...picture, file: KEY, index: 0 },
      { ...picture, name: '' },
      { ...picture, name: 'x'.repeat(PDF_WATERMARK_MAX_NAME_CHARS + 1) },
      { ...picture, scale: { percent: 0 } },
      { ...picture, scale: { percent: PDF_WATERMARK_MAX_SCALE + 1 } },
      { ...picture, scale: { percent: 50.5 } },
      { ...picture, scale: { percent: 50, relative: false } },
      { ...picture, picture: { key: KEY, type: 'gif', width: 4, height: 4 } },
      { ...page, file: 'not a key' },
      { ...page, index: -1 },
      { ...page, index: 1.5 },
      { ...placing },
    ];
    for (const each of bad) expect(Watermark.parse(each)).toBeNull();
    expect(Watermark.defaultScale()).toEqual({
      percent: PDF_WATERMARK_DEFAULT_SCALE,
      relative: true,
    });
  });

  it('reads a text watermark’s scale only relative to the page', () => {
    const fitted = set({ scale: { percent: 80, relative: true } });
    expect(Watermark.parse(fitted)).toEqual(fitted);
    expect(Watermark.parse({ ...set(), scale: { percent: 80 } })).toBeNull();
    expect(Watermark.parse({ ...set(), scale: { percent: 0, relative: true } })).toBeNull();
  });

  it('starts from the defaults', () => {
    expect(Watermark.defaults('Arimo')).toEqual({
      font: 'Arimo',
      size: PDF_WATERMARK_DEFAULT_SIZE_PT,
      colour: '#000000',
      turn: 45,
      opacity: PDF_WATERMARK_DEFAULT_OPACITY,
      offset: [0, 0],
      pages: {},
    });
  });
});

describe('Watermark entries', () => {
  it('keys a watermark by its id, another program’s by theirs', () => {
    expect(Watermark.idOfKey(Watermark.keyOf('w-1'))).toBe('w-1');
    expect(Watermark.idOfKey(Watermark.keyOf(WATERMARK_OTHERS))).toBe(WATERMARK_OTHERS);
    expect(Watermark.idOfKey('headerFooter:w-1')).toBeNull();
    expect(Watermark.idOfKey('watermark:a b')).toBeNull();
    expect(Watermark.isId(WATERMARK_OTHERS)).toBe(false);
    expect(Watermark.isId('w-1')).toBe(true);
    expect(Watermark.isId(Watermark.fresh())).toBe(true);
  });

  it('reads a removal, and another program’s only as removed', () => {
    expect(Watermark.parseEntry('w1', { removed: true })).toEqual({ removed: true });
    expect(Watermark.parseEntry(WATERMARK_OTHERS, { removed: true })).toEqual({ removed: true });
    expect(Watermark.parseEntry(WATERMARK_OTHERS, set())).toBeNull();
    expect(Watermark.parseEntry('w1', set())).toEqual(set());
  });

  it('are written and read as live changes, a stored one held removed', () => {
    const doc = PdfLiveChanges.load();
    expect(PdfChange.apply(doc, PdfChange.watermark('w1', set()))).toBeNull();
    expect(PdfChange.apply(doc, PdfChange.removeWatermark('f1', true))).toBeNull();
    expect([...PdfLiveChanges.watermarks(doc)]).toEqual([
      ['w1', set()],
      ['f1', { removed: true }],
    ]);
    expect(PdfLiveChanges.rewrites(doc)).toBe(true);
    expect(PdfChange.apply(doc, PdfChange.removeWatermark('w1', false))).toBeNull();
    expect([...PdfLiveChanges.watermarks(doc).keys()]).toEqual(['f1']);
  });

  it('hold the picture or PDF a watermark draws, while it stands (blob-store.md "Holds and retention")', () => {
    const doc = PdfLiveChanges.load();
    const { text: _, font: __, size: ___, colour: ____, ...placing } = set();
    const page = { ...placing, file: KEY, index: 0, name: 'a.pdf', scale: { percent: 50 } };
    expect(PdfChange.apply(doc, PdfChange.watermark('w1', page))).toBeNull();
    expect(PdfChange.apply(doc, PdfChange.watermark('w2', set()))).toBeNull();
    expect(pdfDigest(doc).blobKeys).toEqual([KEY]);
    expect(PdfChange.apply(doc, PdfChange.removeWatermark('w1', false))).toBeNull();
    expect(pdfDigest(doc).blobKeys).toEqual([]);
  });
});

describe('Watermark.shown', () => {
  it('stands the file’s and those added, each entry in place of the file’s, in the order added', () => {
    const file = new Map([
      ['f1', set({ added: 5 })],
      ['f2', set({ added: 1 })],
    ]);
    const entries = new Map<string, WatermarkEntry>([
      ['f2', { removed: true }],
      ['n1', set({ added: 3, text: 'COPY' })],
    ]);
    expect(Watermark.shown(file, entries).map(({ id }) => id)).toEqual(['n1', 'f1']);
    expect(Watermark.named(set({ text: 'Not\nfor  release' }))).toBe('Not for release');
  });
});

describe('Watermark.fittedSize', () => {
  const frame = { box: [0, 0, 600, 800] as const, turn: 0 as const };
  it('keeps its own size, or fits its lines to its share of the page as shown', () => {
    expect(Watermark.fittedSize(set(), frame, { width: 200, height: 80 })).toBe(72);
    const fitted = set({ scale: { percent: 50, relative: true } });
    // 200 wide at 72: half of 600 is 300, so 1.5 times as large.
    expect(Watermark.fittedSize(fitted, frame, { width: 200, height: 80 })).toBeCloseTo(108);
    // Sideways, 800 wide and 600 high: the height binds.
    expect(
      Watermark.fittedSize(
        fitted,
        { box: [0, 0, 600, 800], turn: 90 },
        { width: 100, height: 200 },
      ),
    ).toBeCloseTo(108);
    expect(Watermark.fittedSize(fitted, frame, { width: 1, height: 1 })).toBe(
      PDF_WATERMARK_MAX_FITTED_SIZE_PT,
    );
    expect(Watermark.fittedSize(fitted, frame, { width: 0, height: 0 })).toBe(72);
  });

  it('makes the box at least as wide as its widest line', () => {
    const placed = Watermark.placed(set(), { box: [0, 0, 600, 800], turn: 0 }, 2000);
    expect(placed.look.width).toBeCloseTo(2100);
  });
});

describe('Watermark.placed', () => {
  const frame = { box: [0, 0, 600, 800] as const, turn: 0 as const };
  const rise = ((PDF_TEXT_ASCENT_EM - PDF_TEXT_DESCENT_EM) * 72) / 2;

  it('centres one line on the page, turned, at its opacity, as wide as the diagonal', () => {
    const placed = Watermark.placed(set(), { ...frame, box: [...frame.box] });
    expect(placed.look.width).toBe(1000);
    expect(placed.look.at.x).toBeCloseTo(300 - 500);
    expect(placed.look.at.y).toBeCloseTo(400 - rise);
    expect(placed.format).toEqual({ align: 'centre', turn: 45 });
    expect(placed.opacity).toBe(0.5);
    expect(placed.behind).toBe(false);
    expect(placed.text).toEqual([
      { text: 'DRAFT', look: expect.any(Number), format: { colour: '#000000' } },
    ]);
  });

  it('moves by its offset and lifts a first line of several, upright', () => {
    const placed = Watermark.placed(
      set({ text: 'ONE\nTWO\nTHREE', turn: 0, offset: [10, -20], behind: true }),
      { ...frame, box: [...frame.box] },
    );
    const lift = 72 * PDF_TEXT_SINGLE_LEADING;
    expect(placed.look.at.x).toBeCloseTo(310 - 500);
    expect(placed.look.at.y).toBeCloseTo(380 + lift - rise);
    expect(placed.format).toEqual({ align: 'centre' });
    expect(placed.behind).toBe(true);
  });

  it('reads upright on a page turned, its turn added to the page’s', () => {
    const placed = Watermark.placed(set({ turn: 0 }), { box: [0, 0, 600, 800], turn: 90 });
    // Shown 800 wide and 600 high: its middle is the page's middle all the same.
    expect(placed.look.at.x).toBeCloseTo(300 - 500);
    expect(placed.look.at.y).toBeCloseTo(400 - rise);
    expect(placed.format).toEqual({ align: 'centre', turn: 90 });
  });
});
