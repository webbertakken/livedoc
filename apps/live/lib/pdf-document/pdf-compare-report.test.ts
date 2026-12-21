// docs/specs/035-pdf-documents/document-tools.md "The report": a sheet for each row holding a difference, its pages
// drawn by their own engines and tinted where the view tints them; the summary's lines and the list as the view's.
import { describe, expect, it, vi } from 'vitest';
import {
  PDF_COMPARE_REPORT_DPI,
  PDF_COMPARE_REPORT_MAX_SHEETS,
  type CompareDifference,
  type ComparedPages,
  type PageBitmap,
} from '@livedoc/pdf-documents';
import { PDF_COMPARE_COPY } from './pdf-compare';
import {
  COMPARE_REPORT_COPY,
  compareReportFileName,
  compareReportOf,
  reportRows,
  type ReportPageDraw,
} from './pdf-compare-report';
import type { PdfCompareShown } from './usePdfCompare';

// A page's view space: page space turned upside down, 792 points tall, as an unrotated Letter page is drawn.
const BITMAP: PageBitmap = {
  width: 10,
  height: 10,
  rgba: new Uint8ClampedArray(400),
  toView: [1, 0, 0, -1, 0, 792],
};

const side = (name: string, pages: number) =>
  ({
    name,
    engine: { drawPage: vi.fn() },
    pages: Array.from({ length: pages }, () => ({ width: 612, height: 792 })),
    texts: Array.from({ length: pages }, () => null),
  }) as unknown as PdfCompareShown['left'];

const box = [100, 600, 200, 700] as const;

function shownOf(
  rows: readonly ComparedPages[],
  differences: readonly CompareDifference[],
  more: Partial<PdfCompareShown> = {},
): PdfCompareShown {
  return {
    left: side('Contract v1.pdf', 3),
    right: side('this PDF now', 3),
    rows,
    differences,
    line: 'Contract v1.pdf with this PDF now',
    summary: '1 picture changed · 1 page added',
    cut: false,
    textOnly: false,
    documentName: 'Contract',
    ...more,
  };
}

const ROWS: readonly ComparedPages[] = [
  { kind: 'matched', left: 0, right: 0 },
  { kind: 'added', right: 1 },
  { kind: 'matched', left: 1, right: 2 },
  { kind: 'removed', left: 2 },
];
const CHANGED: CompareDifference = {
  kind: 'picture-changed',
  left: 1,
  right: 2,
  leftBox: box,
  rightBox: box,
};

const drawn: ReportPageDraw = vi.fn(async () => ({ jpeg: new Uint8Array([9]), bitmap: BITMAP }));
const fit = () => 0.5;

describe('reportRows', () => {
  it('takes each row holding a difference once, in order', () => {
    const shown = shownOf(ROWS, [
      CHANGED,
      { kind: 'added', right: 1 },
      { kind: 'picture-added', left: 1, right: 2, rightBox: box },
      { kind: 'removed', left: 2 },
    ]);
    expect(reportRows(shown)).toEqual([1, 2, 3]);
  });
});

describe('compareReportOf', () => {
  it('draws each side of a row at the report’s resolution, its tints placed in view points', async () => {
    const report = await compareReportOf(
      shownOf(ROWS, [CHANGED]),
      '20 Dec 2026, 09:00',
      fit,
      drawn,
    );
    expect(drawn).toHaveBeenCalledWith(expect.anything(), 1, 0.5 * (PDF_COMPARE_REPORT_DPI / 72));
    expect(report.sheets).toHaveLength(1);
    const [sheet] = report.sheets;
    expect(sheet!.heading).toBe('Page 3');
    expect(sheet!.left).toMatchObject({
      name: 'Contract v1.pdf, page 2',
      picture: { bytes: new Uint8Array([9]), format: 'jpeg' },
      width: 612,
      height: 792,
      outlined: false,
    });
    // The box outset by 3 points, turned into view space: its top 92 - 3 points from the top.
    expect(typeof sheet!.left === 'string' ? null : sheet!.left.tints).toEqual([
      {
        of: 'object',
        quad: [
          [97, 89],
          [203, 89],
          [97, 195],
          [203, 195],
        ],
      },
    ]);
  });

  it('names the summary’s lines and lists every difference as the view does', async () => {
    const report = await compareReportOf(
      shownOf(ROWS, [CHANGED], { cut: true }),
      '20 Dec 2026, 09:00',
      fit,
      drawn,
    );
    expect(report).toMatchObject({
      title: 'Compare report',
      lines: [
        'Contract v1.pdf with this PDF now',
        'Compared 20 Dec 2026, 09:00',
        `1 picture changed · 1 page added ${PDF_COMPARE_COPY.cut}`,
      ],
      listHeading: 'Differences',
      list: ['Page 3: picture changed'],
    });
    const none = await compareReportOf(shownOf(ROWS, []), 'now', fit, drawn);
    expect(none.list).toEqual([PDF_COMPARE_COPY.none]);
    expect(none.sheets).toEqual([]);
  });

  it('gives a page added or removed its empty place and its outline', async () => {
    const report = await compareReportOf(
      shownOf(ROWS, [
        { kind: 'added', right: 1 },
        { kind: 'removed', left: 2 },
      ]),
      'now',
      fit,
      drawn,
    );
    expect(report.sheets.map((sheet) => sheet.heading)).toEqual(['Page 2', 'Page 3 removed']);
    expect(report.sheets[0]).toMatchObject({ left: 'Page added', right: { outlined: true } });
    expect(report.sheets[1]).toMatchObject({ left: { outlined: true }, right: 'Page removed' });
  });

  it('heads a text-only sheet by its row, an empty place reading "No page", nothing outlined', async () => {
    const report = await compareReportOf(
      shownOf(
        [
          { kind: 'matched', left: 0, right: 0 },
          { kind: 'removed', left: 1 },
        ],
        [
          {
            kind: 'deleted',
            left: 1,
            right: 0,
            leftSpan: null,
            rightSpan: null,
            leftWords: 'b',
            rightWords: '',
          },
        ],
        { textOnly: true },
      ),
      'now',
      fit,
      drawn,
    );
    expect(report.sheets).toMatchObject([
      { heading: 'Page 2', left: { outlined: false }, right: 'No page' },
    ]);
  });

  it('draws no more sheets than a report holds, and says so', async () => {
    const many = PDF_COMPARE_REPORT_MAX_SHEETS + 1;
    const rows = Array.from({ length: many }, (_, at): ComparedPages => ({
      kind: 'added',
      right: at,
    }));
    const shown = shownOf(
      rows,
      rows.map((_, at) => ({ kind: 'added', right: at })),
      { right: side('this PDF now', many) },
    );
    const report = await compareReportOf(shown, 'now', fit, drawn);
    expect(report.sheets).toHaveLength(PDF_COMPARE_REPORT_MAX_SHEETS);
    expect(report.lines.at(-1)).toBe(COMPARE_REPORT_COPY.capped);
  });

  it('fails where a page is not drawn', async () => {
    await expect(
      compareReportOf(shownOf(ROWS, [CHANGED]), 'now', fit, async () => null),
    ).rejects.toThrow('page 2 of the left side was not drawn');
  });
});

describe('compareReportFileName', () => {
  it('names the report after this document', () => {
    expect(compareReportFileName('Contract')).toBe('Contract compared.pdf');
    expect(compareReportFileName('  ')).toBe('Untitled PDF compared.pdf');
  });
});
