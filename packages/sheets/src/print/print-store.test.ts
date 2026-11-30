import { describe, expect, it } from 'vitest';
import { applySheetWrite, inverseSheetWrite, type SheetWrite } from '../store';
import { makeSheets } from '../testing/book';
import { validateSheetCreate, validateWrite } from '../validate';
import type { Sheet } from '../sheet';

// docs/specs/029-sheets/files-and-print.md "Print": print settings kept per sheet, one undo step (D596).
const ctx = { now: 1, by: { id: 'p', name: 'P', color: '#000000' } };
const base = (): Sheet => makeSheets({ 'Sheet 1': { A1: 'x' } }, { rows: 4, cols: 4 })[0]!;
const write = (print: unknown): SheetWrite =>
  ({ kind: 'layout', changes: [{ k: 'print', print }] }) as SheetWrite;

describe('the print change', () => {
  it('keeps settings on the sheet, and undo puts the old ones back', () => {
    const s = base();
    const first = applySheetWrite(s, write({ paper: 'a3' }), ctx);
    expect(first.sheet.layout.print).toEqual({ paper: 'a3' });
    const second = applySheetWrite(first.sheet, write({ landscape: true }), ctx);
    expect(second.sheet.layout.print).toEqual({ landscape: true });
    const undo = inverseSheetWrite(first.sheet, second);
    expect(applySheetWrite(second.sheet, undo, ctx).sheet.layout.print).toEqual({ paper: 'a3' });
    const undoFirst = inverseSheetWrite(s, first);
    expect('print' in applySheetWrite(first.sheet, undoFirst, ctx).sheet.layout).toBe(false);
    const cleared = applySheetWrite(second.sheet, write(null), ctx);
    expect('print' in cleared.sheet.layout).toBe(false);
  });

  it('refuses settings a write may not set', () => {
    const s = base();
    expect(validateWrite(s, write({ paper: 'a3' })).ok).toBe(true);
    expect(validateWrite(s, write(null)).ok).toBe(true);
    expect(validateWrite(s, write({ paper: 'a9' })).ok).toBe(false);
  });

  it('holds a seed to the same', () => {
    const s = base();
    const seed = (print: unknown) =>
      validateSheetCreate({ ...s, layout: { ...s.layout, print } } as Sheet).ok;
    expect(seed({ scale: 'page' })).toBe(true);
    expect(seed({ scale: 'fit' })).toBe(false);
  });
});
