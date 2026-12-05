// @vitest-environment jsdom
// Insert › Function and Σ in a spreadsheet (docs/specs/029-sheets/inserted-objects.md "Functions", D806): a function
// chosen starts in the active cell, below a range of more than one cell with the range, or goes into the open edit at
// its caret; nothing is saved by the menu; a writer's alone.
import { act, cleanup } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { SheetCellEditor } from '@/components/sheets/SheetCellEditor';
import {
  makeSheet,
  renderSheet,
  stubResizeObserver,
  type SheetHarness,
} from '@/components/sheets/sheet-ui-test-utils';
import type { SheetController } from '@/components/sheets/sheet-controller';
import type { FormulaInput } from '@/components/sheets/useFormulaInput';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { FUNCTION_ITEMS } from '@/lib/spreadsheet/spreadsheet-function-menu';
import { useSpreadsheetFunctions } from './useSpreadsheetFunctions';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
import { track } from '@/lib/telemetry';

beforeAll(stubResizeObserver);
beforeEach(() => vi.mocked(track).mockClear());
afterEach(cleanup);

async function setup(opts: { canEdit?: boolean; cells?: Record<string, string> } = {}) {
  const h: SheetHarness = await makeSheet({ rows: 6, cols: 4, cells: opts.cells ?? {} });
  let actions: OfficeActions = {};
  let input: FormulaInput | null = null;
  let ctl: SheetController | null = null;
  renderSheet(
    h,
    (p) => {
      actions = useSpreadsheetFunctions(p.c, p.input, p.actions);
      input = p.input;
      ctl = p.c;
      return <SheetCellEditor input={p.input} />;
    },
    { canEdit: opts.canEdit ?? true },
  );
  return { h, actions: () => actions, input: () => input!, c: () => ctl! };
}

const choose = (actions: OfficeActions, id: string) => act(() => actions[id]!.run());

describe('Insert › Function', () => {
  it('opens the active cell’s edit on =NAME(, saving nothing', async () => {
    const { h, actions, c } = await setup({ cells: { B2: '4' } });
    act(() => h.select('B2'));
    choose(actions(), 'function-math-sumif');
    expect(c().editing).toMatchObject({ r: 1, c: 1, draft: '=SUMIF(' });
    expect(h.cell('B2')?.input).toEqual({ n: 4 });
    expect(track).toHaveBeenCalledWith('Spreadsheet', 'Added', 'Function');
  });

  it('starts below a range of more than one cell, with the range (D806)', async () => {
    const { h, actions, c } = await setup({ cells: { A1: '1', A2: '2', A3: '3' } });
    act(() => h.select('A1:A3'));
    choose(actions(), 'function-first-sum');
    expect(c().editing).toMatchObject({ r: 3, c: 0, draft: '=SUM(A1:A3)' });
    expect(c().selection.active).toEqual({ r: 3, c: 0 });
  });

  it('starts in the active cell when the range ends on the last row', async () => {
    const { h, actions, c } = await setup();
    act(() => h.select('B5:B6', 'B5'));
    choose(actions(), 'function-all-average');
    expect(c().editing).toMatchObject({ r: 4, c: 1, draft: '=AVERAGE(' });
  });

  it('goes into the open edit at its caret, and with = into an empty one', async () => {
    const { h, actions, input, c } = await setup();
    act(() => h.select('A1'));
    act(() => c().setEditing({ r: 0, c: 0, draft: '=1+', origin: 'cell' }));
    act(() => input().setCaret(3));
    choose(actions(), 'function-first-max');
    expect(c().editing?.draft).toBe('=1+MAX(');
    act(() => c().setEditing({ r: 0, c: 0, draft: '', origin: 'cell' }));
    act(() => input().setCaret(0));
    choose(actions(), 'function-first-min');
    expect(c().editing?.draft).toBe('=MIN(');
  });

  it('binds every place of the menu for a writer, and none for a reader', async () => {
    const writer = await setup();
    expect(Object.keys(writer.actions()).sort()).toEqual(Object.keys(FUNCTION_ITEMS).sort());
    cleanup();
    const reader = await setup({ canEdit: false });
    expect(reader.actions()).toEqual({});
  });
});
