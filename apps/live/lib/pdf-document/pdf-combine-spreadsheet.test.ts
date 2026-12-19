// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { WorkbookRecord, type SheetJson } from '@livedoc/sheets';
import type { PrintDocument } from '@/lib/spreadsheet/print/print-document';
import { combineSpreadsheetPdf } from './pdf-combine-spreadsheet';

// docs/specs/035-pdf-documents/organising-pages.md "Combining files": a spreadsheet joins as one, every sheet not
// hidden in the sheet bar's order, laid out in the first sheet's print settings, written by its Download > PDF's writer.

const loadDocument = vi.hoisted(() => vi.fn());
const allSheets = vi.hoisted(() => vi.fn());
const write = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api/documents', () => ({ apiLoadDocument: loadDocument }));
vi.mock('@/lib/api/sheets', () => ({ fetchAllSheets: allSheets }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
vi.mock('@/lib/spreadsheet/print/print-pdf', () => ({
  writeSheetsPdf: write,
  browserObjectDrawing: () => ({}),
  canvasMeasure: () => (text: string, font: { px: number }) => text.length * font.px * 0.5,
}));

const sheet = (id: string, title: string, x: Partial<SheetJson> = {}): SheetJson => ({
  id,
  tabId: `${id}-tab`,
  title,
  layout: { rows: ['r1'], cols: ['c1'] },
  cells: [{ r: 'r1', c: 'c1', i: { s: `In ${title}` } }],
  rev: 1,
  createdAt: 0,
  updatedAt: 0,
  updatedBy: { id: '', name: 'Someone', color: '#94a3b8' },
  ...x,
});

const record = WorkbookRecord.create({ locale: 'en-GB', timeZone: 'UTC' });
const source = { ownerId: 'ada', documentId: 'budget', tab: { id: 'b-tab' } as never };
const NOW = () => new Date(Date.UTC(2026, 11, 22, 9, 30));

describe('combineSpreadsheetPdf', () => {
  it('writes every sheet not hidden in the sheet bar\u2019s order, titled with the spreadsheet\u2019s name', async () => {
    loadDocument.mockResolvedValue({
      name: 'Budget',
      workbook: record,
      tabs: [{ id: 'b-tab' }, { id: 'a-tab' }, { id: 'h-tab' }],
    });
    allSheets.mockResolvedValue([
      sheet('a', 'Second'),
      sheet('b', 'First'),
      sheet('h', 'Hidden', { layout: { rows: ['r1'], cols: ['c1'], hidden: true } }),
    ]);
    write.mockResolvedValue({ ok: true, bytes: Uint8Array.of(37) });

    expect([...(await combineSpreadsheetPdf(source, NOW))!]).toEqual([37]);
    expect(allSheets).toHaveBeenCalledWith({
      ownerId: 'ada',
      documentId: 'budget',
      shareCode: null,
      tabId: null,
    });
    const [printed, title] = write.mock.calls[0]! as [
      Extract<PrintDocument, { ok: true }>,
      string,
    ];
    expect(title).toBe('Budget');
    const sheetsPrinted = Array.from({ length: printed.count }, (_, at) =>
      JSON.stringify(printed.page(at)),
    );
    expect(sheetsPrinted.findIndex((page) => page.includes('In First'))).toBeLessThan(
      sheetsPrinted.findIndex((page) => page.includes('In Second')),
    );
    expect(sheetsPrinted.some((page) => page.includes('In Hidden'))).toBe(false);
  });

  it('makes none of a spreadsheet with every sheet hidden, or one its writer refuses', async () => {
    loadDocument.mockResolvedValue({ name: '', workbook: record, tabs: [] });
    allSheets.mockResolvedValue([
      sheet('h', 'Hidden', { layout: { rows: ['r1'], cols: ['c1'], hidden: true } }),
    ]);
    expect(await combineSpreadsheetPdf(source, NOW)).toBeNull();
    allSheets.mockResolvedValue([sheet('a', 'Only')]);
    write.mockResolvedValue({ ok: false });
    expect(await combineSpreadsheetPdf(source, NOW)).toBeNull();
    expect(write.mock.lastCall![1]).toBe('Untitled spreadsheet');
  });

  it('throws for a document that is no spreadsheet, or is gone, so it is said as unread', async () => {
    loadDocument.mockResolvedValue({ name: 'Notes', workbook: null, tabs: [] });
    await expect(combineSpreadsheetPdf(source, NOW)).rejects.toThrow('not a spreadsheet');
    loadDocument.mockResolvedValue(null);
    await expect(combineSpreadsheetPdf(source, NOW)).rejects.toThrow('not a spreadsheet');
  });
});
