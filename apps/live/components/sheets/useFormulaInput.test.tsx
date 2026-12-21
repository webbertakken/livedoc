// @vitest-environment jsdom
// The keys of a cell being edited (docs/specs/029-sheets/sheet.md "Editing", "Writing formulas"): Enter, Tab and
// their Shift forms save and move, Alt+Enter breaks the line, Ctrl/⌘+Enter fills the selection, Escape throws the
// edit away, F4 cycles a reference's $ parts, the function list takes the arrows, Tab and Enter, and typing over a
// cell an arrow ends the edit (or, in a formula, points at a cell).
import { act, fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { track } from '@/lib/telemetry';
import { makeSheet, renderSheet, type SheetHarness } from './sheet-ui-test-utils';
import { SheetCellEditor } from './SheetCellEditor';
import { functionHelpCompact, functionHelpHidden } from './function-help-pref';
import { formulaPreviewHidden } from './formula-preview-pref';
import type { SheetActions } from './useSheetActions';
import type { FormulaInput } from './useFormulaInput';
import { writeSheetSuggestionControl } from '@/lib/spreadsheet/sheet-suggestion-controls';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

let actions: SheetActions;
let input: FormulaInput;
function show(h: SheetHarness, at = 'B2') {
  return renderSheet(
    h,
    (p) => {
      actions = p.actions;
      input = p.input;
      return <SheetCellEditor input={p.input} />;
    },
    { at },
  );
}
const editor = () => screen.getByRole<HTMLTextAreaElement>('textbox');
const key = (
  k: string,
  mods: Partial<Record<'shiftKey' | 'altKey' | 'ctrlKey' | 'metaKey', boolean>> = {},
) => fireEvent.keyDown(editor(), { key: k, ...mods });
const draft = (h: SheetHarness) => h.ctl().editing?.draft;
const active = (h: SheetHarness) => h.ctl().selection.active;

describe('the formula input', () => {
  let h: SheetHarness;
  beforeEach(async () => {
    h = await makeSheet({ cells: { B2: 'old' } });
  });
  const edit = (origin: 'type' | 'cell', text?: string) =>
    act(() => actions.startEdit(origin, text));

  it('saves on Enter and moves down, Shift+Enter up, Tab right, Shift+Tab left', async () => {
    show(h);
    for (const [mods, k, to, text] of [
      [{}, 'Enter', { r: 2, c: 1 }, 'a'],
      [{ shiftKey: true }, 'Enter', { r: 1, c: 1 }, 'b'],
      [{}, 'Tab', { r: 1, c: 2 }, 'c'],
      [{ shiftKey: true }, 'Tab', { r: 1, c: 1 }, 'd'],
    ] as const) {
      edit('type', text);
      key(k, mods);
      expect(h.ctl().editing).toBeNull();
      expect(active(h)).toEqual(to);
    }
    expect([h.value('B3'), h.value('B2'), h.value('C2')]).toEqual(['b', 'c', 'd']);
    // A formula's functions are counted the first time they are saved.
    edit('type', '=SUM(1,2)');
    key('Enter');
    expect(track).toHaveBeenCalledWith('Sheet', 'Used', 'SUM');
    expect(track).toHaveBeenCalledWith('Sheet', 'Changed', 'Formula');
  });

  it('throws the edit away on Escape', () => {
    show(h);
    edit('cell');
    fireEvent.change(editor(), { target: { value: 'new' } });
    key('Escape');
    expect(h.ctl().editing).toBeNull();
    expect(h.value('B2')).toBe('old');
    expect(active(h)).toEqual({ r: 1, c: 1 });
  });

  it('hides the function help card on Shift+F1 and shows it again, in a formula only (surface.md D131)', () => {
    show(h);
    edit('type', '=SUM(');
    expect(screen.getByRole('note')).toBeTruthy();
    key('F1', { shiftKey: true });
    expect(screen.queryByRole('note')).toBeNull();
    key('F1', { shiftKey: true });
    expect(screen.getByRole('note')).toBeTruthy();
    edit('type', 'plain');
    key('F1', { shiftKey: true });
    expect(functionHelpHidden()).toBe(false);
  });

  it('makes the help card compact on F1 and full again, by its chevron too (surface.md D813)', () => {
    show(h);
    edit('type', '=SUM(');
    const card = () => screen.getByRole('note');
    expect(card().textContent).toContain('Adds numbers and the numbers in ranges');
    key('F1');
    expect(card().textContent).toContain('SUM(');
    expect(card().textContent).not.toContain('Adds numbers and the numbers in ranges');
    expect(functionHelpCompact()).toBe(true);
    const chevron = screen.getByRole('button', { name: 'Full help' });
    expect(chevron.getAttribute('aria-expanded')).toBe('false');
    fireEvent.pointerDown(chevron);
    expect(card().textContent).toContain('Adds numbers and the numbers in ranges');
    expect(screen.getByRole('button', { name: 'Full help' }).getAttribute('aria-expanded')).toBe(
      'true',
    );
    expect(h.ctl().editing?.draft).toBe('=SUM(');
    edit('type', 'plain');
    key('F1');
    expect(functionHelpCompact()).toBe(false);
  });

  it('breaks the line at the caret on Alt+Enter', () => {
    show(h);
    edit('cell', 'ab');
    editor().setSelectionRange(1, 1);
    key('Enter', { altKey: true });
    expect(draft(h)).toBe('a\nb');
    key('Enter');
    expect(h.value('B2')).toBe('a\nb');
  });

  it('fills every selected cell on Ctrl+Enter or ⌘+Enter, staying put', () => {
    show(h);
    act(() => h.select('A1:B2', 'A1'));
    edit('type', '5');
    key('Enter', { ctrlKey: true });
    expect([h.value('A1'), h.value('B1'), h.value('A2'), h.value('B2')]).toEqual([5, 5, 5, 5]);
    expect(active(h)).toEqual({ r: 0, c: 0 });
    edit('type', '6');
    key('Enter', { metaKey: true });
    expect(h.value('B2')).toBe(6);
  });

  it('cycles a reference’s $ parts on F4, and leaves anything else', () => {
    show(h);
    edit('cell', '=A1');
    key('F4');
    expect(draft(h)).toBe('=$A$1');
    key('F4');
    expect(draft(h)).toBe('=A$1');
    edit('cell', '=1+2');
    key('F4');
    expect(draft(h)).toBe('=1+2');
  });

  // grid-and-editing.md "Formulas" (D140): Ctrl+Shift+Enter wraps the formula, the edit kept open.
  it('wraps a formula in ARRAYFORMULA on Ctrl+Shift+Enter, and fills as Ctrl+Enter outside one', () => {
    show(h);
    edit('cell', '=A1:A3*2');
    key('Enter', { ctrlKey: true, shiftKey: true });
    expect(draft(h)).toBe('=ARRAYFORMULA(A1:A3*2)');
    expect(editor().selectionStart).toBe('=ARRAYFORMULA(A1:A3*2)'.length);
    key('Enter', { ctrlKey: true, shiftKey: true });
    expect(h.ctl().editing).toBeNull();
    act(() => h.select('A1:A2', 'A1'));
    edit('type', '7');
    key('Enter', { ctrlKey: true, shiftKey: true });
    expect([h.value('A1'), h.value('A2')]).toEqual([7, 7]);
  });

  it('ends an edit typed over a cell with an arrow, moving that way', () => {
    show(h);
    edit('type', 'x');
    key('ArrowRight');
    expect(h.ctl().editing).toBeNull();
    expect(h.value('B2')).toBe('x');
    expect(active(h)).toEqual({ r: 1, c: 2 });
  });

  it('leaves the arrows to the caret in an edit begun in the cell', () => {
    show(h);
    edit('cell');
    key('ArrowLeft');
    key('a');
    expect(draft(h)).toBe('old');
    expect(h.ctl().editing).not.toBeNull();
  });

  it('points at cells with the arrows in a formula typed over a cell, Shift growing a range', () => {
    show(h);
    edit('type', '=');
    key('ArrowDown');
    expect(draft(h)).toBe('=B3');
    key('ArrowRight');
    expect(draft(h)).toBe('=C3');
    key('ArrowDown', { shiftKey: true });
    expect(draft(h)).toBe('=C3:C4');
    // Typing ends pointing: the next arrow starts again from the cell being edited.
    fireEvent.change(editor(), { target: { value: '=C3:C4+' } });
    key('ArrowUp');
    expect(draft(h)).toBe('=C3:C4+B1');
    // Shift before any pointing is a plain reference.
    fireEvent.change(editor(), { target: { value: '=C3:C4+B1*' } });
    key('ArrowLeft', { shiftKey: true });
    expect(draft(h)).toBe('=C3:C4+B1*A2');
    key('Enter');
    expect(h.ctl().editing).toBeNull();
    expect(h.cell('B2')?.input).toBeTruthy();
  });

  it('switches range selection with F2 or Ctrl+E in a formula, for the rest of the edit (D814)', () => {
    show(h);
    edit('cell', '=SUM(');
    // Begun in the cell, the arrows move the caret; F2 points instead.
    key('ArrowDown');
    expect(draft(h)).toBe('=SUM(');
    key('F2');
    key('ArrowDown');
    expect(draft(h)).toBe('=SUM(B3');
    key('ArrowRight', { shiftKey: true });
    expect(draft(h)).toBe('=SUM(B3:C3');
    // Ctrl+E switches it off again: the arrows are the caret's.
    key('e', { ctrlKey: true });
    key('ArrowDown');
    expect(draft(h)).toBe('=SUM(B3:C3');
    act(() => actions.cancelEdit());
    // Begun by typing, it starts on; F2 turns it off.
    edit('type', '=');
    key('F2');
    key('ArrowDown');
    expect(draft(h)).toBe('=');
    expect(h.ctl().editing).not.toBeNull();
    // In a draft that is no formula the keys do nothing.
    act(() => actions.cancelEdit());
    edit('type', 'x');
    key('F2');
    key('ArrowRight');
    expect(h.ctl().editing).toBeNull();
    expect(h.value('B2')).toBe('x');
  });

  it('previews what a formula gives, hidden and shown again by F9 (D816)', () => {
    show(h);
    edit('type', '=');
    const preview = () => screen.queryByLabelText('Result preview');
    expect(preview()).toBeNull();
    fireEvent.change(editor(), { target: { value: '=LEN(B2', selectionStart: 7 } });
    expect(preview()?.textContent).toBe('3');
    key('F9');
    expect(preview()).toBeNull();
    expect(formulaPreviewHidden()).toBe(true);
    key('F9');
    expect(preview()?.textContent).toBe('3');
    fireEvent.change(editor(), { target: { value: '=1/0', selectionStart: 4 } });
    expect(preview()?.textContent).toBe('#DIV/0!');
    fireEvent.change(editor(), { target: { value: 'plain', selectionStart: 5 } });
    key('F9');
    expect(preview()).toBeNull();
    expect(formulaPreviewHidden()).toBe(false);
  });

  it('does nothing with an arrow where a formula has no place for a reference', () => {
    show(h);
    edit('type', '=1');
    key('ArrowDown');
    expect(draft(h)).toBe('=1');
    expect(h.ctl().editing).not.toBeNull();
  });

  it('steps through the function list with the arrows and takes one with Enter or Tab', () => {
    show(h);
    edit('type', '=');
    fireEvent.change(editor(), { target: { value: '=COUN', selectionStart: 5 } });
    const names = () =>
      screen
        .getAllByRole('option')
        .map((o) => o.querySelector('[data-function-name]')!.textContent);
    const picked = () =>
      screen.getAllByRole('option').findIndex((o) => o.getAttribute('aria-selected') === 'true');
    const all = names();
    key('ArrowUp');
    expect(picked()).toBe(all.length - 1);
    key('ArrowDown');
    expect(picked()).toBe(0);
    key('ArrowDown');
    expect(picked()).toBe(1);
    key('Enter');
    expect(draft(h)).toBe(`=${all[1]}(`);
    // Picked one, the list starts from the top again.
    fireEvent.change(editor(), { target: { value: '=MI', selectionStart: 3 } });
    expect(picked()).toBe(0);
    const first = names()[0];
    key('Tab');
    expect(draft(h)).toBe(`=${first}(`);
    expect(h.ctl().editing).not.toBeNull();
  });

  it('saves with Shift+Enter even while the function list is open', () => {
    show(h);
    edit('type', '=');
    fireEvent.change(editor(), { target: { value: '=SUM', selectionStart: 4 } });
    expect(screen.getByRole('listbox')).toBeTruthy();
    key('Enter', { shiftKey: true });
    // Saved as typed (not the listed function taken), moving up.
    expect(h.ctl().editing).toBeNull();
    expect(active(h)).toEqual({ r: 0, c: 1 });
  });

  it('says a draft is too long for a cell', () => {
    show(h);
    edit('type', 'x'.repeat(10_001));
    key('Enter');
    expect(screen.getByRole('alert').textContent).toBe('A cell holds up to 10,000 characters');
  });

  it('ignores keys, changes and picks with no edit or list to take them', () => {
    show(h);
    const stopPropagation = vi.fn();
    act(() =>
      input.onKeyDown({ key: 'Enter', stopPropagation, currentTarget: editorLike() } as never),
    );
    expect(stopPropagation).toHaveBeenCalled();
    act(() => input.onChange({ target: { value: 'x', selectionStart: 1 } } as never));
    expect(h.ctl().editing).toBeNull();
    edit('cell', 'plain');
    act(() => input.accept('SUM', null));
    expect(draft(h)).toBe('plain');
  });

  it('takes a function picked without a field to put the caret in', () => {
    show(h);
    edit('type', '=');
    fireEvent.change(editor(), { target: { value: '=AVERAGEI', selectionStart: 9 } });
    act(() => input.accept('AVERAGEIF', null));
    expect(draft(h)).toBe('=AVERAGEIF(');
  });
});

function editorLike() {
  return document.createElement('textarea');
}

// settings.md "Suggestion controls": Enable Autocomplete offers the column's one fitting text (D572), and Enable
// Named Function Suggestions lists the spreadsheet's named functions; each the person's own.
describe('the suggestion controls', () => {
  let h: SheetHarness;
  beforeEach(async () => {
    localStorage.clear();
    h = await makeSheet({ cells: { B1: 'Banana', B3: 'Cherry', B4: 'Cherry pie', C1: 'Bandit' } });
  });
  const type = (text: string) => {
    act(() => actions.startEdit('type', ''));
    fireEvent.change(editor(), { target: { value: text, selectionStart: text.length } });
  };
  const offered = () => document.querySelector('[data-autocomplete]')?.textContent ?? null;

  it('shows the rest of the column’s one fitting text, and Enter saves it as the column writes it', () => {
    show(h);
    type('ban');
    expect(offered()).toBe('ana');
    expect(screen.getByText('Autocomplete, Enter to accept: Banana')).toBeTruthy();
    key('Enter');
    expect(h.value('B2')).toBe('Banana');
    expect(active(h)).toEqual({ r: 2, c: 1 });
  });

  it('takes the offer on Tab too, moving right', () => {
    show(h);
    type('Cherry ');
    key('Tab');
    expect(h.value('B2')).toBe('Cherry pie');
    expect(active(h)).toEqual({ r: 1, c: 2 });
  });

  it('offers nothing when two texts fit, and saves what was typed', () => {
    show(h);
    type('Che');
    expect(offered()).toBeNull();
    key('Enter');
    expect(h.value('B2')).toBe('Che');
  });

  it('drops the offer on Backspace until the next change', () => {
    show(h);
    type('ban');
    key('Backspace');
    expect(offered()).toBeNull();
    expect(draft(h)).toBe('ban');
    key('Enter');
    expect(h.value('B2')).toBe('ban');
  });

  it('offers nothing with Enable Autocomplete off', () => {
    writeSheetSuggestionControl('autocomplete', false, null);
    show(h);
    type('ban');
    expect(offered()).toBeNull();
  });

  it('lists named functions only with Enable Named Function Suggestions on', async () => {
    h.store.workbook('t1').setFunctions([{ name: 'DOUBLE', params: ['x'], body: '=x*2' }]);
    show(h);
    type('=DOU');
    expect(screen.getByRole('option', { name: /DOUBLE/ })).toBeTruthy();
    act(() => writeSheetSuggestionControl('namedFunctionSuggestions', false, null));
    expect(screen.queryByRole('option', { name: /DOUBLE/ })).toBeNull();
  });
});
