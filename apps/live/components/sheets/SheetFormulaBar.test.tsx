// @vitest-environment jsdom
// The formula bar (docs/specs/029-sheets/sheet.md "Formula bar"): the name box selects what is typed in it, and fx
// shows the active cell's input (a spilled cell's greyed and read-only) and edits it as the cell does.
import { act, fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SHEET_ID, makeSheet, renderSheet, type SheetHarness } from './sheet-ui-test-utils';
import { SheetFormulaBar } from './SheetFormulaBar';
import { SheetNavigationContext } from './sheet-navigation';
import { resetFormulaBarHeight } from './useFormulaBarHeight';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

function show(h: SheetHarness, opts: { canEdit?: boolean; canShape?: boolean; at?: string } = {}) {
  return renderSheet(
    h,
    ({ actions, input }) => <SheetFormulaBar actions={actions} input={input} />,
    opts,
  );
}
const nameBox = () => screen.getByLabelText<HTMLInputElement>('Name box');
const fx = () => screen.getByLabelText<HTMLTextAreaElement>('Formula bar');

describe('the formula bar', () => {
  let h: SheetHarness;
  let grid: HTMLDivElement;
  beforeEach(async () => {
    resetFormulaBarHeight();
    h = await makeSheet({
      cells: { A1: '=1+1', A2: 'two\nlines', B1: '=SEQUENCE(3)', C1: 'plain' },
    });
    grid = document.createElement('div');
    grid.tabIndex = 0;
    document.body.appendChild(grid);
    return () => grid.remove();
  });
  const withGrid = () => act(() => h.ctl().setGridEl(grid));

  it('names the selection in the name box', () => {
    show(h);
    expect(nameBox().value).toBe('A1');
    act(() => h.select('B2:C3'));
    expect(nameBox().value).toBe('B2:C3');
  });

  it('selects a reference or range typed in the name box', () => {
    show(h);
    withGrid();
    fireEvent.focus(nameBox());
    fireEvent.change(nameBox(), { target: { value: 'b4' } });
    expect(nameBox().value).toBe('b4');
    fireEvent.keyDown(nameBox(), { key: 'Enter' });
    expect(h.ctl().selection.active).toEqual({ r: 3, c: 1 });
    expect(document.activeElement).toBe(grid);
    expect(nameBox().value).toBe('B4');
    fireEvent.focus(nameBox());
    fireEvent.change(nameBox(), { target: { value: 'B4:D6' } });
    fireEvent.keyDown(nameBox(), { key: 'Enter' });
    expect(h.ctl().selection.ranges).toEqual([{ r1: 3, c1: 1, r2: 5, c2: 3 }]);
  });

  // A formula the cell cannot take (a missing bracket) kept its editor open while the name box moved the selection on:
  // every key after it went nowhere. The name box saves an open edit first, as a press on another cell does.
  it('saves an open edit before going where the name box says, and keeps one that cannot be saved', () => {
    show(h);
    withGrid();
    const go = (text: string) => {
      fireEvent.focus(nameBox());
      fireEvent.change(nameBox(), { target: { value: text } });
      fireEvent.keyDown(nameBox(), { key: 'Enter' });
    };
    act(() => h.ctl().setEditing({ r: 0, c: 3, origin: 'cell', draft: '=(1+2' }));
    go('C5');
    expect(h.ctl().editing).toMatchObject({ r: 0, c: 3, draft: '=(1+2' });
    expect(h.ctl().selection.active).toEqual({ r: 0, c: 0 });
    act(() => h.ctl().setEditing({ r: 0, c: 3, origin: 'cell', draft: '=2+2' }));
    go('C5');
    expect(h.ctl().editing).toBeNull();
    expect(h.value('D1')).toBe(4);
    expect(h.ctl().selection.active).toEqual({ r: 4, c: 2 });
  });

  it('names the selection with a new name, selects a named range, and says why a name cannot be one', () => {
    show(h, { at: 'C2' });
    withGrid();
    act(() => h.select('B1:B3'));
    const type = (text: string) => {
      fireEvent.focus(nameBox());
      fireEvent.change(nameBox(), { target: { value: text } });
      fireEvent.keyDown(nameBox(), { key: 'Enter' });
    };
    type('Amounts');
    expect(h.store.sheet(h.ctl().sheet.id)!.layout.names).toMatchObject([{ name: 'Amounts' }]);
    // The selection is exactly the named range: the box shows its name.
    expect(nameBox().value).toBe('Amounts');
    act(() => h.select('D5'));
    type('amounts');
    expect(h.ctl().selection.ranges).toEqual([{ r1: 0, c1: 1, r2: 2, c2: 1 }]);
    act(() => h.select('D5'));
    type('true');
    expect(h.toast).toHaveBeenLastCalledWith('TRUE and FALSE cannot be names');
    // A reference past the grid says so (Rate2 reads as a cell, as a formula would read it).
    type('Rate2');
    expect(h.toast).toHaveBeenLastCalledWith('There is no RATE2 on this sheet');
    expect(h.store.sheet(h.ctl().sheet.id)!.layout.names).toHaveLength(1);
  });

  // docs/specs/029-sheets/surface.md "Formula bar", D129: the name box's arrow lists the sheet's named ranges.
  it('lists the sheet’s named ranges under the name box’s arrow, and a pick selects one', () => {
    show(h);
    withGrid();
    const list = () => screen.getByRole('button', { name: 'Named Ranges' });
    fireEvent.click(list());
    const none = screen.getByRole('menuitem', { name: /No named ranges/ });
    expect(none.getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(list());
    expect(screen.queryByRole('menuitem', { name: /No named ranges/ })).toBeNull();
    act(() => h.select('B1:B3'));
    fireEvent.focus(nameBox());
    fireEvent.change(nameBox(), { target: { value: 'Amounts' } });
    fireEvent.keyDown(nameBox(), { key: 'Enter' });
    act(() => h.select('D5'));
    fireEvent.click(list());
    const amounts = screen.getByRole('menuitem', { name: /Amounts/ });
    expect(amounts.textContent).toContain('B1:B3');
    fireEvent.click(amounts);
    expect(h.ctl().selection.ranges).toEqual([{ r1: 0, c1: 1, r2: 2, c2: 1 }]);
    expect(document.activeElement).toBe(grid);
  });

  it('has a handle on its foot that sets its height in lines (surface.md D130)', () => {
    show(h);
    const handle = screen.getByRole('separator', { name: 'Formula bar height' });
    expect(handle.getAttribute('aria-valuenow')).toBe('1');
    fireEvent.keyDown(handle, { key: 'ArrowDown' });
    expect(Number(fx().getAttribute('rows'))).toBeLessThanOrEqual(2);
    fireEvent.doubleClick(handle);
    expect(fx().getAttribute('rows')).toBe('1');
  });

  // The steps themselves, within a third of the grid, are useFormulaBarHeight.test.tsx's; jsdom's grid has no height.
  it('takes Ctrl+Down and Ctrl+Up in its input as its height, read-only too (surface.md D815)', () => {
    show(h, { canEdit: false });
    expect(fireEvent.keyDown(fx(), { key: 'ArrowDown', ctrlKey: true })).toBe(false);
    expect(fireEvent.keyDown(fx(), { key: 'ArrowUp', ctrlKey: true })).toBe(false);
    expect(fireEvent.keyDown(fx(), { key: 'ArrowUp' })).toBe(true);
  });

  it('takes them in an edit too, the draft and the edit kept', () => {
    show(h, { at: 'C1' });
    withGrid();
    fireEvent.focus(fx());
    expect(fireEvent.keyDown(fx(), { key: 'ArrowDown', ctrlKey: true })).toBe(false);
    expect(h.ctl().editing).toMatchObject({ origin: 'bar', draft: 'plain' });
    expect(h.ctl().selection.active).toEqual({ r: 0, c: 2 });
  });

  it('points from its own cell with range selection switched on by F2 (grid-and-editing.md D814)', () => {
    show(h, { at: 'C1' });
    withGrid();
    fireEvent.focus(fx());
    fireEvent.change(fx(), { target: { value: '=', selectionStart: 1 } });
    fireEvent.keyDown(fx(), { key: 'F2' });
    fireEvent.keyDown(fx(), { key: 'ArrowDown' });
    expect(h.ctl().editing?.draft).toBe('=C2');
  });

  it('previews what a formula typed in it gives, drawn in the cell’s format (grid-and-editing.md D816)', () => {
    show(h, { at: 'C1' });
    withGrid();
    fireEvent.focus(fx());
    fireEvent.change(fx(), { target: { value: '=A1*2', selectionStart: 5 } });
    expect(screen.getByLabelText('Result preview').textContent).toBe('4');
    expect(h.value('C1')).toBe('plain');
  });

  // docs/specs/029-sheets/sheet.md "Named Ranges": naming is an Editor's; a Participant writes cells only, and still
  // goes to a name that is there.
  it('names nothing for a Participant, who still goes to an existing name', () => {
    const { rows, cols } = h.store.sheet(SHEET_ID)!.layout;
    h.store.write(SHEET_ID, {
      kind: 'layout',
      changes: [
        {
          k: 'name',
          name: 'Top',
          range: { r1: rows[0]!, c1: cols[0]!, r2: rows[0]!, c2: cols[0]! },
        },
      ],
    });
    show(h, { canEdit: true, canShape: false });
    withGrid();
    act(() => h.select('B1:B3'));
    const type = (text: string) => {
      fireEvent.focus(nameBox());
      fireEvent.change(nameBox(), { target: { value: text } });
      fireEvent.keyDown(nameBox(), { key: 'Enter' });
    };
    type('Amounts');
    expect(h.store.sheet(h.ctl().sheet.id)!.layout.names).toMatchObject([{ name: 'Top' }]);
    // Said, not swallowed: the same line any other change to the sheet's shape gives.
    expect(h.toast).toHaveBeenCalledWith(
      "Only an editor can change a Sheet's rows, columns or settings.",
    );
    type('top');
    expect(h.ctl().selection.ranges).toEqual([{ r1: 0, c1: 0, r2: 0, c2: 0 }]);
  });

  it('ignores what is not a reference on the grid, and restores on Escape or blur', () => {
    show(h, { at: 'C2' });
    withGrid();
    // Enter with nothing typed (the box never focused) stays put.
    fireEvent.keyDown(nameBox(), { key: 'Enter' });
    expect(h.ctl().selection.active).toEqual({ r: 1, c: 2 });
    // Not a reference, and not a name (a name starts with a letter or _).
    for (const text of ['3d', 'Z99', 'A1:A20']) {
      fireEvent.focus(nameBox());
      fireEvent.change(nameBox(), { target: { value: text } });
      fireEvent.keyDown(nameBox(), { key: 'Enter' });
      expect(h.ctl().selection.active).toEqual({ r: 1, c: 2 });
    }
    fireEvent.focus(nameBox());
    fireEvent.change(nameBox(), { target: { value: 'A3' } });
    fireEvent.keyDown(nameBox(), { key: 'Escape' });
    expect(nameBox().value).toBe('C2');
    expect(document.activeElement).toBe(grid);
    fireEvent.focus(nameBox());
    fireEvent.change(nameBox(), { target: { value: 'A3' } });
    fireEvent.keyDown(nameBox(), { key: 'x' });
    fireEvent.blur(nameBox());
    expect(nameBox().value).toBe('C2');
    expect(h.ctl().selection.active).toEqual({ r: 1, c: 2 });
  });

  it('shows the active cell’s input as typed, up to three lines tall', () => {
    show(h);
    expect(fx().value).toBe('=1+1');
    expect(fx().rows).toBe(1);
    act(() => h.select('A2'));
    expect(fx().value).toBe('two\nlines');
    expect(fx().rows).toBe(2);
    act(() => h.select('E8'));
    expect(fx().value).toBe('');
  });

  it('shows a spilled cell’s formula greyed and read-only', () => {
    show(h, { at: 'B2' });
    expect(fx().value).toBe('=SEQUENCE(3)');
    expect(fx().readOnly).toBe(true);
    expect(fx().style.color).not.toBe('');
    fireEvent.focus(fx());
    expect(h.ctl().editing).toBeNull();
    act(() => h.select('B1'));
    expect(fx().readOnly).toBe(false);
    expect(fx().style.color).toBe('');
  });

  it('is read-only for someone who may not edit', () => {
    show(h, { canEdit: false });
    expect(fx().readOnly).toBe(true);
    fireEvent.focus(fx());
    expect(h.ctl().editing).toBeNull();
  });

  it('starts an edit when focused, with the draft coloured, and saves it on Enter', () => {
    show(h, { at: 'C1' });
    withGrid();
    fireEvent.focus(fx());
    expect(h.ctl().editing).toMatchObject({ r: 0, c: 2, origin: 'bar', draft: 'plain' });
    expect(document.activeElement).toBe(fx());
    fireEvent.change(fx(), { target: { value: '=A1*2' } });
    expect(h.ctl().editing?.draft).toBe('=A1*2');
    // The reference shows in its colour in the overlay drawn under the transparent text.
    const ref = screen.getByText('A1');
    expect(ref.tagName).toBe('SPAN');
    expect(ref.style.color).not.toBe('');
    fireEvent.select(fx());
    fireEvent.keyDown(fx(), { key: 'Enter' });
    expect(h.ctl().editing).toBeNull();
    expect(h.value('C1')).toBe(4);
    expect(h.ctl().selection.active).toEqual({ r: 1, c: 2 });
  });

  it('shows the function list and argument hint under it, and why a formula cannot be saved', () => {
    show(h, { at: 'C1' });
    fireEvent.focus(fx());
    fireEvent.change(fx(), { target: { value: '=SUMI', selectionStart: 5 } });
    const list = screen.getByRole('listbox', { name: 'Functions' });
    expect(list.textContent).toContain('SUMIF');
    fireEvent.pointerDown(screen.getByText('SUMIF').closest('li')!);
    expect(h.ctl().editing?.draft).toBe('=SUMIF(');
    act(() => h.ctl().setEditing({ ...h.ctl().editing!, draft: '=1+' }));
    fireEvent.keyDown(fx(), { key: 'Enter' });
    expect(screen.getByRole('alert').textContent).not.toBe('');
    expect(h.ctl().editing).not.toBeNull();
  });

  it('keeps presses and double-clicks to itself', () => {
    const outer = vi.fn();
    renderSheet(h, ({ actions, input }) => (
      <div onPointerDown={outer} onDoubleClick={outer}>
        <SheetFormulaBar actions={actions} input={input} />
      </div>
    ));
    fireEvent.pointerDown(nameBox());
    fireEvent.doubleClick(nameBox());
    expect(outer).not.toHaveBeenCalled();
  });
});

// docs/specs/029-sheets/sheet.md "Named ranges" (unique in the workbook) and surface.md D129 (every sheet's names).
describe('the name box in a workbook', () => {
  const OTHER = 'other0000';
  const nameOther = (h: SheetHarness, name: string) => {
    const { rows, cols } = h.store.sheet(OTHER)!.layout;
    h.store.write(OTHER, {
      kind: 'layout',
      changes: [
        { k: 'name', name, range: { r1: rows[0]!, c1: cols[0]!, r2: rows[1]!, c2: cols[0]! } },
      ],
    });
  };
  const type = (text: string) => {
    fireEvent.focus(nameBox());
    fireEvent.change(nameBox(), { target: { value: text } });
    fireEvent.keyDown(nameBox(), { key: 'Enter' });
  };

  it('refuses a name another sheet has, in a spreadsheet and on a Plan tab alike', async () => {
    const h = await makeSheet({ otherTitles: ['Rates'] });
    nameOther(h, 'Rate');
    show(h);
    act(() => h.select('B1'));
    type('RATE');
    // Without a way to open the other sheet (a Plan Sheet) the name is not listed here, and still taken.
    expect(h.toast).toHaveBeenLastCalledWith('Another named range is called that');
    expect(h.store.sheet(SHEET_ID)!.layout.names).toBeUndefined();
  });

  it('lists another sheet’s names with their sheet, and goes there by a pick or by its name typed', async () => {
    const h = await makeSheet({ otherTitles: ['Rates'] });
    nameOther(h, 'Rate');
    const open = vi.fn();
    renderSheet(h, ({ actions, input }) => (
      <SheetNavigationContext.Provider value={open}>
        <SheetFormulaBar actions={actions} input={input} />
      </SheetNavigationContext.Provider>
    ));
    fireEvent.click(screen.getByRole('button', { name: 'Named Ranges' }));
    const rate = screen.getByRole('menuitem', { name: /Rate/ });
    expect(rate.textContent).toContain('Rates!A1:A2');
    fireEvent.click(rate);
    expect(open).toHaveBeenLastCalledWith(OTHER, { r1: 0, c1: 0, r2: 1, c2: 0 });
    type('rate');
    expect(open).toHaveBeenCalledTimes(2);
    expect(h.ctl().selection.ranges).toEqual([{ r1: 0, c1: 0, r2: 0, c2: 0 }]);
  });
});

describe('the formula bar on a formatted number', () => {
  it('shows a date as the date, and a percent unformatted (formulas.md)', async () => {
    const h = await makeSheet({ cells: { A1: '8/10/2026', A2: '12%' } });
    show(h);
    act(() => h.select('A1'));
    // Never the serial number (46303): the date in the locale's short form, which reads back as the same date.
    expect(fx().value).toMatch(/^0?8\/10\/2026$/);
    act(() => h.select('A2'));
    expect(fx().value).toBe('0.12');
  });
});

describe('nameBoxMenu', () => {
  it('runs nothing for an empty list', async () => {
    const { nameBoxMenu } = await import('./NameBoxList');
    const goTo = vi.fn();
    const menu = nameBoxMenu([], goTo);
    expect(menu.entries.map((e) => (e.kind === 'item' ? e.label : '-'))).toEqual([
      'No named ranges',
    ]);
    menu.actions['no-named-ranges']!.run();
    expect(goTo).not.toHaveBeenCalled();
  });
});
