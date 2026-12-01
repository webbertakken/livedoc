import { describe, expect, it } from 'vitest';
import {
  defaultPaper,
  fillPrintFields,
  isPrintSettings,
  pageGeometry,
  printFieldOn,
  resolvePrint,
  SHEET_PRINT_BREAKS_MAX,
  storedPrint,
  withPrintField,
} from './print-settings';

// docs/specs/029-sheets/files-and-print.md "Print", D596.
describe('resolvePrint', () => {
  it('fills a sheet without its own with the defaults, Letter where the locale prints on it (D596)', () => {
    expect(resolvePrint(undefined, 'en-US')).toEqual({
      paper: 'letter',
      landscape: false,
      scale: 'width',
      margins: 'normal',
      grid: true,
      order: 'down',
      align: { h: 'l', v: 't' },
      head: {},
      foot: {},
      repeatRows: true,
      repeatCols: true,
      notes: false,
    });
    expect(defaultPaper('en-GB')).toBe('a4');
    expect(defaultPaper('fr-CA')).toBe('letter');
  });

  it('keeps a sheet only what differs from the defaults, and nothing when nothing does', () => {
    const r = resolvePrint({ paper: 'a3', landscape: true, grid: false }, 'en-GB');
    expect(storedPrint(r, 'en-GB')).toEqual({ paper: 'a3', landscape: true, grid: false });
    expect(storedPrint(resolvePrint(undefined, 'nl-NL'), 'nl-NL')).toBeUndefined();
    const all = resolvePrint(
      {
        scale: { percent: 80 },
        margins: 'wide',
        order: 'over',
        align: { h: 'c', v: 'b' },
        head: { l: '{title}' },
        foot: { r: '{page} of {pages}' },
        repeatRows: false,
        repeatCols: false,
        notes: true,
      },
      'en-US',
    );
    expect(storedPrint(all, 'en-US')).toEqual({
      scale: { percent: 80 },
      margins: 'wide',
      order: 'over',
      align: { h: 'c', v: 'b' },
      head: { l: '{title}' },
      foot: { r: '{page} of {pages}' },
      repeatRows: false,
      repeatCols: false,
      notes: true,
    });
  });

  it('keeps a sheet its custom page breaks, and none when it has none (D598)', () => {
    const r = resolvePrint(undefined, 'en-GB');
    expect(storedPrint(r, 'en-GB', { rows: ['r5'], cols: [] })).toEqual({
      breaks: { rows: ['r5'] },
    });
    expect(storedPrint(r, 'en-GB', { rows: [], cols: ['c2', 'c9'] })).toEqual({
      breaks: { cols: ['c2', 'c9'] },
    });
    expect(storedPrint(r, 'en-GB', { rows: [] })).toBeUndefined();
  });
});

describe('pageGeometry', () => {
  it('turns the paper for Landscape and gives the margins in points', () => {
    const g = pageGeometry(resolvePrint({ paper: 'a4', landscape: true, margins: 'narrow' }, 'en'));
    expect(g).toEqual({ width: 842, height: 595, margins: { t: 18, r: 18, b: 18, l: 18 } });
    const custom = pageGeometry(
      resolvePrint({ paper: 'letter', margins: { t: 1, r: 0.5, b: 0, l: 2 } }, 'en'),
    );
    expect(custom.margins).toEqual({ t: 72, r: 36, b: 0, l: 144 });
    expect(pageGeometry(resolvePrint(undefined, 'en-US')).margins).toEqual({
      t: 54,
      r: 50.4,
      b: 54,
      l: 50.4,
    });
  });
});

describe('the header and footer checkboxes', () => {
  it('puts each checkbox in its place, date and time sharing the header right', () => {
    let r = resolvePrint(undefined, 'en');
    r = withPrintField(r, 'pageNumbers', true);
    r = withPrintField(r, 'title', true);
    r = withPrintField(r, 'sheetName', true);
    r = withPrintField(r, 'time', true);
    r = withPrintField(r, 'date', true);
    expect(r.foot).toEqual({ r: '{page} of {pages}' });
    expect(r.head).toEqual({ l: '{title}', c: '{sheet}', r: '{date} {time}' });
    expect(printFieldOn(r, 'date')).toBe(true);
    r = withPrintField(r, 'date', false);
    expect(r.head.r).toBe('{time}');
    expect(printFieldOn(r, 'date')).toBe(false);
    r = withPrintField(r, 'title', false);
    expect(printFieldOn(r, 'title')).toBe(false);
    expect(storedPrint(r, 'en')?.head).toEqual({ c: '{sheet}', r: '{time}' });
  });

  it('fills the fields in the words', () => {
    const values = {
      page: 2,
      pages: 5,
      title: 'Q3',
      sheet: 'Sales',
      date: '1/2/2026',
      time: '9:00',
    };
    expect(fillPrintFields('{page} of {pages}', values)).toBe('2 of 5');
    expect(fillPrintFields('{title} - {sheet} {date} {time} {other}', values)).toBe(
      'Q3 - Sales 1/2/2026 9:00 {other}',
    );
  });
});

describe('isPrintSettings', () => {
  it('takes what the view writes', () => {
    expect(isPrintSettings({})).toBe(true);
    expect(
      isPrintSettings({
        paper: 'b5',
        landscape: true,
        scale: { percent: 400 },
        margins: { t: 0, r: 3, b: 1, l: 0.5 },
        grid: false,
        order: 'over',
        align: { h: 'r', v: 'm' },
        head: { l: 'x', c: '', r: '{date}' },
        foot: { c: 'y' },
        repeatRows: false,
        repeatCols: false,
      }),
    ).toBe(true);
    expect(isPrintSettings({ scale: 'page', margins: 'wide', notes: true })).toBe(true);
    expect(isPrintSettings({ breaks: { rows: ['row1', 'row2'], cols: ['col1'] } })).toBe(true);
    expect(
      isPrintSettings({
        breaks: { rows: Array.from({ length: SHEET_PRINT_BREAKS_MAX }, (_, i) => `row${i}`) },
      }),
    ).toBe(true);
  });

  it('refuses anything else', () => {
    for (const bad of [
      null,
      [],
      'a4',
      { paper: 'a6' },
      { landscape: false },
      { scale: { percent: 9 } },
      { scale: { percent: 401 } },
      { scale: { percent: 50.5 } },
      { scale: 'fit' },
      { margins: { t: 0, r: 0, b: 0 } },
      { margins: { t: -1, r: 0, b: 0, l: 0 } },
      { margins: { t: 3.1, r: 0, b: 0, l: 0 } },
      { margins: 'tiny' },
      { grid: true },
      { order: 'down' },
      { align: { h: 'l' } },
      { align: { v: 't' } },
      { align: { x: 'c' } },
      { head: { l: 3 } },
      { head: { top: 'x' } },
      { foot: { l: 'x'.repeat(201) } },
      { repeatRows: true },
      { repeatCols: true },
      { notes: false },
      { other: 1 },
      { breaks: [] },
      { breaks: { rows: 'row1' } },
      { breaks: { rows: [''] } },
      { breaks: { rows: ['row1', 'row1'] } },
      { breaks: { cols: [3] } },
      { breaks: { pages: ['row1'] } },
      { breaks: { rows: Array.from({ length: SHEET_PRINT_BREAKS_MAX + 1 }, (_, i) => `row${i}`) } },
    ])
      expect(isPrintSettings(bad), JSON.stringify(bad)).toBe(false);
  });
});
