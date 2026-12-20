// docs/specs/035-pdf-documents/document-tools.md "The report": the summary's pages, then a landscape sheet a row with
// the two pages drawn side by side, fitted, tinted as the view tints them; tagged, each sheet's heading a bookmark.
import { describe, expect, it } from 'vitest';
import { PDF_COMPARE_REPORT_MAX_SHEETS } from '../limits';
import { markFaceFiles, pngOf, readerWasm } from '../testing/fixtures';
import {
  compareReportPages,
  REPORT_SHEET,
  writeCompareReport,
  type CompareReport,
  type CompareReportPage,
} from './compare-report-pages';
import { createPdfEngine } from './index';
import type { LaidOutItem } from './laid-out-pages';

const AT = new Date(Date.UTC(2026, 11, 20, 9));

const side = (name: string, more: Partial<CompareReportPage> = {}): CompareReportPage => ({
  name,
  picture: { bytes: pngOf(4, 4, [255, 255, 255, 255]), format: 'png' },
  width: 612,
  height: 792,
  tints: [],
  outlined: false,
  ...more,
});

const WORDS = [
  [72, 100],
  [132, 100],
  [72, 112],
  [132, 112],
] as const;

const REPORT: CompareReport = {
  title: 'Compare report',
  lines: [
    'Contract v1.pdf with this PDF now',
    'Compared 20 Dec 2026, 09:00',
    '1 replaced · 1 page added',
  ],
  listHeading: 'Differences',
  list: ['Page 1: ‘thirty’ replaced by ‘sixty’', 'Page 2 added'],
  sheets: [
    {
      heading: 'Page 1',
      left: side('Contract v1.pdf, page 1', { tints: [{ of: 'words', quad: WORDS }] }),
      right: side('this PDF now, page 1', {
        tints: [
          { of: 'words', quad: WORDS },
          { of: 'object', quad: WORDS },
        ],
      }),
    },
    {
      heading: 'Page 2',
      left: 'Page added',
      right: side('this PDF now, page 2', { outlined: true }),
    },
  ],
};

// A measure of half a point a character at every size, for the layout's own rules.
const measure = (text: string, size: number) => ([...text].length * size) / 2;

const ofKind = <K extends LaidOutItem['kind']>(items: readonly LaidOutItem[], kind: K) =>
  items.filter((item): item is Extract<LaidOutItem, { kind: K }> => item.kind === kind);

describe('compareReportPages', () => {
  const laid = compareReportPages(REPORT, measure);
  const [, first, second] = laid.pages;

  it('sets the summary first, then a landscape sheet a row, each heading a bookmark', () => {
    expect(laid.pages).toHaveLength(3);
    expect(laid.pages[0]).toMatchObject({ width: 595.28, height: 841.89 });
    expect(first).toMatchObject(REPORT_SHEET);
    expect(laid.outline.map((heading) => [heading.title, heading.page])).toEqual([
      ['Differences', 0],
      ['Page 1', 1],
      ['Page 2', 2],
    ]);
  });

  it('draws the two pages side by side at one scale, fitted to their columns', () => {
    const [left, right] = ofKind(first!.items, 'picture');
    expect(left!.height).toBeCloseTo(right!.height, 5);
    expect(left!.x + left!.width).toBeLessThan(right!.x);
    expect(right!.x + right!.width).toBeLessThanOrEqual(REPORT_SHEET.width - 36 + 0.01);
    expect(left!.y + left!.height).toBeLessThanOrEqual(REPORT_SHEET.height - 36 + 0.01);
  });

  it('tints words filled and struck through on the left, underlined on the right, an object dashed', () => {
    const [picture] = ofKind(first!.items, 'picture');
    const scale = picture!.width / 612;
    const boxes = ofKind(first!.items, 'box');
    expect(boxes).toHaveLength(2);
    expect(boxes[0]).toMatchObject({ colour: '#c5221f', opacity: 0.22 });
    expect(boxes[0]!.x).toBeCloseTo(picture!.x + 72 * scale, 5);
    expect(boxes[0]!.width).toBeCloseTo(60 * scale, 5);
    const lines = ofKind(first!.items, 'line');
    const solid = lines.filter((line) => !line.dash);
    // The strike runs through the words' middle, the underline along their foot.
    expect(solid[0]!.y1).toBeCloseTo(picture!.y + 106 * scale, 5);
    expect(solid[1]!.y1).toBeCloseTo(picture!.y + 112 * scale, 5);
    expect(lines.filter((line) => line.dash === 'dashed')).toHaveLength(4);
  });

  it('draws an empty place saying why, and a page added outlined in its colour', () => {
    const texts = ofKind(second!.items, 'text').map((text) => text.text);
    expect(texts).toEqual(['Page 2', 'Page added', 'this PDF now, page 2']);
    const lines = ofKind(second!.items, 'line');
    expect(lines.filter((line) => line.dash === 'dashed')).toHaveLength(4);
    expect(lines.filter((line) => !line.dash && line.colour === '#137333')).toHaveLength(4);
  });

  it('tags each page drawn a figure named, the tints left out as artifacts', () => {
    const figures = laid.tags.filter((tag) => tag.role === 'Figure');
    expect(figures.map((figure) => figure.alt)).toEqual([
      'Contract v1.pdf, page 1',
      'this PDF now, page 1',
      'this PDF now, page 2',
    ]);
    const tagged = new Set(
      laid.tags.flatMap((tag) => tag.kids.map((kid) => ('item' in kid ? kid.item.join(':') : ''))),
    );
    first!.items.forEach((item, at) => {
      if (item.kind === 'box' || item.kind === 'line') expect(tagged.has(`1:${at}`)).toBe(false);
    });
  });

  it('cuts a name too wide for its column with "…"', () => {
    const long = compareReportPages(
      { ...REPORT, sheets: [{ ...REPORT.sheets[0]!, left: side('x'.repeat(200)) }] },
      measure,
    );
    const label = ofKind(long.pages[1]!.items, 'text')[1]!;
    expect(label.text.endsWith('…')).toBe(true);
    expect(label.width).toBeLessThanOrEqual((REPORT_SHEET.width - 72 - 24) / 2);
  });

  it('leaves out sheets past the most a report holds', () => {
    const many = compareReportPages(
      {
        ...REPORT,
        sheets: Array.from({ length: PDF_COMPARE_REPORT_MAX_SHEETS + 1 }, () => REPORT.sheets[1]!),
      },
      measure,
    );
    expect(many.pages).toHaveLength(1 + PDF_COMPARE_REPORT_MAX_SHEETS);
  });
});

describe('writeCompareReport', () => {
  it('writes a PDF the reader opens, its words and bookmarks read back', async () => {
    const written = await writeCompareReport(REPORT, markFaceFiles, AT);
    if (!written.ok) throw new Error(`refused: ${written.refusal}`);
    expect(written.missing).toBe(0);
    const engine = await createPdfEngine({ wasm: readerWasm() });
    const open = await engine.open(written.bytes);
    if (!open.ok) throw new Error('the report did not open');
    expect(open.pages).toHaveLength(3);
    expect(open.pages[1]!.width).toBeCloseTo(REPORT_SHEET.width, 1);
    expect((await engine.pageText(0))!.text).toContain('Page 1: ‘thirty’ replaced by ‘sixty’');
    expect((await engine.pageText(2))!.text).toContain('Page added');
    expect((await engine.outline()).items.map((item) => item.title)).toEqual([
      'Differences',
      'Page 1',
      'Page 2',
    ]);
    await engine.close();
  });

  it('is refused where the faces do not load', async () => {
    const written = await writeCompareReport(
      REPORT,
      () => Promise.reject(new Error('offline')),
      AT,
    );
    expect(written).toEqual({ ok: false, refusal: 'face' });
  });
});
