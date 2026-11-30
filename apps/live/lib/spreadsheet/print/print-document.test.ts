// docs/specs/029-sheets/files-and-print.md "Print": a print's pages numbered across every sheet it covers, Selected
// Cells printing only the selection, refused past 1,000 pages.
import { describe, expect, it } from 'vitest';
import {
  applySheetWrite,
  emptySheet,
  NOBODY,
  resolvePrint,
  Workbook,
  type Sheet,
} from '@livedoc/sheets';
import type { LaidOutText } from '@livedoc/pdf-documents/laid-out';
import { facesOf, printDocument } from './print-document';

function sheet(id: string, title: string, text: string): Sheet {
  return applySheetWrite(
    emptySheet({
      id,
      tabId: `tab-${id}`,
      title,
      layout: { rows: ['r1', 'r2'], cols: ['c1', 'c2'] },
    }),
    { kind: 'cells', cells: [{ r: 'r2', c: 'c2', i: { s: text } }] },
    { now: 0, by: NOBODY },
  ).sheet;
}

const wb = new Workbook({
  sheets: [sheet('sheetA', 'One', 'a'), sheet('sheetB', 'Two', 'b')],
  locale: 'en-GB',
});
const base = {
  wb,
  resolved: resolvePrint({ foot: { r: '{sheet} {page} of {pages}' } }, 'en-GB'),
  font: 'Arial',
  title: 'Budget',
  date: '',
  time: '',
  measure: (text: string) => text.length * 6,
};
const words = (doc: ReturnType<typeof printDocument>, at: number) =>
  doc.ok
    ? doc
        .page(at)
        .page.items.filter((i): i is LaidOutText => i.kind === 'text')
        .map((i) => i.text)
    : [];

describe('printDocument', () => {
  it('numbers the pages across every sheet, each footer naming its sheet', () => {
    const doc = printDocument({
      ...base,
      what: 'workbook',
      sheetIds: ['sheetB', 'sheetA'],
      selection: null,
    });
    expect(doc).toMatchObject({ ok: true, count: 2 });
    expect(words(doc, 0)).toEqual(['b', 'Two 1 of 2']);
    expect(words(doc, 1)).toEqual(['a', 'One 2 of 2']);
    expect(facesOf([doc.ok ? doc.page(0) : null!, doc.ok ? doc.page(1) : null!])).toHaveLength(1);
  });

  it('prints only the selection for Selected Cells', () => {
    const doc = printDocument({
      ...base,
      what: 'selection',
      sheetIds: ['sheetA'],
      selection: { r1: 0, c1: 0, r2: 0, c2: 1 },
    });
    expect(words(doc, 0)).toEqual(['One 1 of 1']);
  });

  it('refuses a print past 1,000 pages, counted', () => {
    const tiny = resolvePrint(
      { paper: 'statement', scale: { percent: 400 }, margins: { t: 3, r: 3, b: 3, l: 3 } },
      'en-GB',
    );
    const many = Array.from({ length: 600 }, () => 'sheetA');
    const doc = printDocument({
      ...base,
      resolved: tiny,
      what: 'sheet',
      sheetIds: many,
      selection: null,
    });
    expect(doc.ok).toBe(false);
    expect(doc.count).toBeGreaterThan(1000);
  });
});
