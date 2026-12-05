// docs/specs/029-sheets/grid-and-editing.md "Clipboard": the Paste formatting chip's choices (D822).
import { describe, expect, it } from 'vitest';
import { book } from './testing/book';
import { applySheetWrite, type SheetWrite } from './store';
import { clipFromRange } from './clipboard';
import type { PastedCell } from './clipboard-read';
import { pasteClip, pasteExternal, type PasteMode } from './commands-paste';
import { pasteChoices, pastedPrint } from './paste-choices';
import { inputAsText } from './typed-input';
import { cellKey, type CellFormat } from './sheet';
import type { GridRange } from './address';

const ctx = { now: 1, by: { id: '', name: '', color: '#000000' } };

function setup(cells: Record<string, string>, rows = 10) {
  const b = book(cells, { rows, cols: 6 });
  const id = b.sheets[0]!.id;
  const apply = (w: SheetWrite) => {
    const r = applySheetWrite(b.sheets[0]!, w, ctx);
    b.sheets[0] = r.sheet;
    b.wb.updateSheet(r.sheet, w.kind === 'cells' ? r.touched : undefined);
  };
  const layout = () => b.sheets[0]!.layout;
  const cell = (r: number, c: number) =>
    b.sheets[0]!.cells.get(cellKey(layout().rows[r]!, layout().cols[c]!));
  const text = (r: number, c: number) => inputAsText(cell(r, c)?.input, b.wb.ctxFor(id), 'en-GB');
  const format = (r: number, c: number, f: CellFormat) =>
    apply({ kind: 'cells', cells: [{ r: layout().rows[r]!, c: layout().cols[c]!, f }] });
  const note = (r: number, c: number, n: string) =>
    apply({ kind: 'cells', cells: [{ r: layout().rows[r]!, c: layout().cols[c]!, n }] });
  return { b, id, apply, layout, cell, text, format, note };
}

type Setup = ReturnType<typeof setup>;

// A copy of A1:B1 pasted at `to`, its choices worked out before it lands, as the grid does.
function pasteOwn(t: Setup, to: GridRange) {
  const clip = clipFromRange(t.b.wb, t.id, { r1: 0, c1: 0, r2: 0, c2: 1 })!;
  const as = (mode: PasteMode) => pasteClip(t.b.wb, t.id, to, clip, mode);
  const pasted = as('all')!;
  const choices = pasteChoices(t.b.wb, t.id, pasted, as);
  t.apply(pasted.edits[0]!.write);
  return choices;
}

const at = (r: number, c: number): GridRange => ({ r1: r, c1: c, r2: r, c2: c });

describe('pasteChoices', () => {
  it('offers the three choices over the pasted range when the copy carries formats', () => {
    const t = setup({ A1: '1', B1: '=A1*2' });
    t.format(0, 0, { b: true });
    const choices = pasteOwn(t, at(3, 2))!;
    expect(choices.sheetId).toBe(t.id);
    expect(choices.range).toEqual({ r1: 3, c1: 2, r2: 3, c2: 3 });
    expect(Object.keys(choices.cells).sort()).toEqual(['formats', 'keep', 'values']);
  });

  it('offers nothing when no pasted cell carries a format', () => {
    const t = setup({ A1: '1', B1: '2' });
    expect(pasteOwn(t, at(3, 2))).toBeNull();
  });

  it('Paste Values Only puts the values over the cells as they were, their formats and notes kept', () => {
    const t = setup({ A1: '1', B1: '=A1*2' });
    t.format(0, 0, { b: true });
    t.format(3, 2, { i: true });
    t.note(3, 2, 'kept');
    const choices = pasteOwn(t, at(3, 2))!;
    expect(t.cell(3, 2)?.format).toEqual({ b: true });
    t.apply({ kind: 'cells', cells: choices.cells.values });
    expect(t.text(3, 2)).toBe('1');
    expect(t.text(3, 3)).toBe('2');
    expect(t.cell(3, 2)?.format).toEqual({ i: true });
    expect(t.cell(3, 2)?.note).toBe('kept');
    expect(t.cell(3, 3)?.format).toBeUndefined();
  });

  it('Paste Format Only puts the formats over the cells as they were, their inputs kept', () => {
    const t = setup({ A1: '1', B1: '2', C4: 'was' });
    t.format(0, 0, { b: true });
    const choices = pasteOwn(t, at(3, 2))!;
    expect(t.text(3, 2)).toBe('1');
    t.apply({ kind: 'cells', cells: choices.cells.formats });
    expect(t.text(3, 2)).toBe('was');
    expect(t.cell(3, 3)?.input).toBeUndefined();
    expect(t.cell(3, 2)?.format).toEqual({ b: true });
  });

  it('Keep Source Formatting puts the paste back as it landed after another pick', () => {
    const t = setup({ A1: '1', B1: '=A1*2', C4: 'was' });
    t.format(0, 0, { b: true });
    const choices = pasteOwn(t, at(3, 2))!;
    const landed = pastedPrint(t.b.sheets[0]!, choices);
    t.apply({ kind: 'cells', cells: choices.cells.values });
    expect(pastedPrint(t.b.sheets[0]!, choices)).not.toBe(landed);
    t.apply({ kind: 'cells', cells: choices.cells.keep });
    expect(pastedPrint(t.b.sheets[0]!, choices)).toBe(landed);
    expect(t.text(3, 3)).toBe('=C4*2');
  });

  it('offers nothing for a paste that adds rows', () => {
    const t = setup({ A1: '1', B1: '2' }, 4);
    t.format(0, 0, { b: true });
    const clip = clipFromRange(t.b.wb, t.id, { r1: 0, c1: 0, r2: 1, c2: 1 })!;
    const as = (mode: PasteMode) => pasteClip(t.b.wb, t.id, at(3, 0), clip, mode);
    const pasted = as('all')!;
    expect(pasted.edits[0]!.write.kind).toBe('layout');
    expect(pasteChoices(t.b.wb, t.id, pasted, as)).toBeNull();
  });

  it('offers the choices for formatted cells pasted from elsewhere', () => {
    const t = setup({ C4: 'was' });
    const rows: PastedCell[][] = [[{ text: '5', format: { b: true } }]];
    const as = (mode: PasteMode) => pasteExternal(t.b.wb, t.id, at(3, 2), rows, mode);
    const choices = pasteChoices(t.b.wb, t.id, as('all')!, as)!;
    t.apply({ kind: 'cells', cells: choices.cells.values });
    expect(t.text(3, 2)).toBe('5');
    expect(t.cell(3, 2)?.format).toBeUndefined();
  });
});

describe('pastedPrint', () => {
  it('changes with any pasted cell, never with a cell outside the range', () => {
    const t = setup({ A1: '1', B1: '2' });
    t.format(0, 0, { b: true });
    const choices = pasteOwn(t, at(3, 2))!;
    const landed = pastedPrint(t.b.sheets[0]!, choices);
    t.format(5, 5, { i: true });
    expect(pastedPrint(t.b.sheets[0]!, choices)).toBe(landed);
    t.format(3, 3, { i: true });
    expect(pastedPrint(t.b.sheets[0]!, choices)).not.toBe(landed);
  });
});
