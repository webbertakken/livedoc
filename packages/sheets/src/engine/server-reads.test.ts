// What a server works out of a workbook has an end over all its cells (docs/specs/029-sheets/performance.md "On a
// server"): each formula alone stays inside its own budget, and a thousand of them did not.
import { describe, expect, it } from 'vitest';
import { cpuBudgetMs, cpuMsOf } from '@livedoc/vitest-config/cpu-time';
import { CellMap } from '../cells/cell-map';
import { workbookFileFor } from '../files/write-workbook';
import { compileFormula } from '../formula/stored';
import { cellKey, type Sheet } from '../sheet';
import { WorkbookRecord } from '../workbook-record';
import { workbookEngine } from '../workbook-engine';

const ROWS = 2_000;
const FORMULAS = 1_000;
// Room for the first few sums and no more.
const READS = 20_000;
const record = WorkbookRecord.create({ locale: 'en-GB', timeZone: 'UTC' });

// Column A holds numbers; column B sums nearly all of them, over and over.
function sums(): Sheet {
  const layout = {
    rows: Array.from({ length: ROWS }, (_, i) => `r${i}`),
    cols: ['c0', 'c1'],
  };
  const sheet: Sheet = {
    id: 's1',
    tabId: 't1',
    title: 'Sums',
    layout,
    cells: new CellMap(),
    rev: 0,
    createdAt: 0,
    updatedAt: 0,
    updatedBy: { id: '', name: '', color: '#000000' },
  };
  const ctx = {
    own: { id: sheet.id, title: sheet.title, layout },
    byTitle: () => undefined,
    byId: () => undefined,
  };
  for (let r = 0; r < ROWS; r++) {
    sheet.cells.set(cellKey(`r${r}`, 'c0'), { input: { n: 1 } });
    if (r >= FORMULAS) continue;
    const compiled = compileFormula(`=SUM(A1:A${ROWS - r})`, ctx);
    if (compiled.ok) sheet.cells.set(cellKey(`r${r}`, 'c1'), { input: { f: compiled.formula } });
  }
  return sheet;
}

describe('a workbook worked out on a server', () => {
  it('gives every value while it stays inside its budget', () => {
    const wb = workbookEngine([sums()], record, 10_000_000);
    expect(wb.value('s1', FORMULAS - 1, 1)).toBe(ROWS - FORMULAS + 1);
    expect(wb.overworked).toBe(false);
  });

  it('stops past it: what was worked out stands, the rest says it is too large, numbers are still read', () => {
    const wb = workbookEngine([sums()], record, READS);
    const ms = cpuMsOf(() => {
      for (let r = 0; r < FORMULAS; r++) wb.value('s1', r, 1);
    });
    expect(ms).toBeLessThan(cpuBudgetMs(200));
    expect(wb.overworked).toBe(true);
    expect(wb.value('s1', 0, 1)).toBe(ROWS);
    expect(wb.value('s1', FORMULAS - 1, 1)).toMatchObject({ e: '#NUM!' });
    expect(wb.value('s1', ROWS - 1, 0)).toBe(1);
  });

  it('writes a file whose formulas are all there, without the values it does not have', () => {
    const file = workbookFileFor([sums()], record, workbookEngine([sums()], record, READS));
    const cells = file.sheets[0]!.cells;
    const formulas = cells.filter((cell) => cell.formula);
    expect(formulas).toHaveLength(FORMULAS);
    expect(formulas[0]!.value).toEqual({ k: 'n', v: ROWS });
    expect(formulas.at(-1)!.value).toBeUndefined();
    expect(cells.some((cell) => cell.value?.k === 'e')).toBe(false);
    expect(cells.filter((cell) => !cell.formula)).toHaveLength(ROWS);
  });
});
