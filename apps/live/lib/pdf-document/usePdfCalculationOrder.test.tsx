// @vitest-environment jsdom
// building-fields.md "Tab order and calculation order": More ▸ Calculation order lists the calculated fields in the
// order they calculate, the order set first; Move up and Move down are one step of undo on the field's page; a
// calculation reading a field calculated later is flagged; offered only while building.
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  PageName,
  PdfChangeset,
  PdfLiveChanges,
  type CalculatedField,
  type PageField,
  type PdfChange,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { pageField } from '@/lib/testing/page-field';
import { track } from '@/lib/telemetry';
import { usePdfCalculationOrder } from './usePdfCalculationOrder';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
afterEach(() => vi.clearAllMocks());

const PAGES = [{ name: PageName.ofObject(4) }, { name: PageName.ofObject(9) }];
const sum = (...fields: string[]): CalculatedField['calculation'] => ({
  kind: 'simple',
  fn: 'SUM',
  fields,
});
// The file's order: Total before Sub, which it reads.
const LISTED: readonly CalculatedField[] = [
  { name: 'Total', calculation: sum('Sub') },
  { name: 'Sub', calculation: sum('a', 'b') },
];
const FIELDS: readonly (readonly PageField[])[] = [
  [pageField({ name: 'a' })],
  [pageField({ name: 'Total' }), pageField({ name: 'Sub' })],
];

function setUp(building = true, listed: readonly CalculatedField[] = LISTED) {
  const doc = PdfLiveChanges.load();
  const steps: string[] = [];
  const engine = { calculationOrder: vi.fn(async () => listed) };
  const write = (page: PageName, _at: number, changes: readonly PdfChange[]) => {
    steps.push(page);
    return PdfChangeset.apply(doc, changes).ok;
  };
  const view = renderHook(
    ({ on }: { on: boolean }) =>
      usePdfCalculationOrder({ engine, doc, building: on, pages: PAGES, fields: FIELDS, write }),
    { initialProps: { on: building } },
  );
  return { doc, view, steps, engine };
}

describe('the calculation order', () => {
  it('is offered only while building, and asks nothing until it shows', () => {
    const { view, engine } = setUp(false);
    expect(view.result.current).toBeNull();
    view.rerender({ on: true });
    expect(view.result.current).toMatchObject({ open: false, rows: null });
    expect(engine.calculationOrder).not.toHaveBeenCalled();
  });

  it('lists the calculated fields in order, a field reading one calculated later flagged', async () => {
    const { view } = setUp();
    act(() => view.result.current!.setOpen(true));
    await waitFor(() => expect(view.result.current!.rows).not.toBeNull());
    expect(view.result.current!.rows).toEqual([
      { name: 'Total', later: 'Sub' },
      { name: 'Sub', later: null },
    ]);
  });

  it('moves a field, one step on its page, the order set first and the flag gone', async () => {
    const { doc, view, steps } = setUp();
    act(() => view.result.current!.setOpen(true));
    await waitFor(() => expect(view.result.current!.rows).not.toBeNull());
    expect(view.result.current!.can('Total', 'up')).toBe(false);
    expect(view.result.current!.can('Sub', 'down')).toBe(false);
    act(() => view.result.current!.move('Sub', 'up'));
    expect(steps).toEqual([PAGES[1]!.name]);
    expect(PdfLiveChanges.calculationOrder(doc)).toEqual(['Sub', 'Total']);
    expect(view.result.current!.rows).toEqual([
      { name: 'Sub', later: null },
      { name: 'Total', later: null },
    ]);
    expect(track).toHaveBeenCalledWith('Pdf', 'Reordered', 'CalculationOrder');
    expect(debugLog).toHaveBeenCalledWith('[pdf] calculation-order-set count=2');
  });

  it('closes when building stops', () => {
    const { view } = setUp();
    act(() => view.result.current!.setOpen(true));
    view.rerender({ on: false });
    expect(view.result.current).toBeNull();
    view.rerender({ on: true });
    expect(view.result.current!.open).toBe(true);
  });

  it('says the order is empty where nothing calculates, and logs a failed read', async () => {
    const empty = setUp(true, []);
    act(() => empty.view.result.current!.setOpen(true));
    await waitFor(() => expect(empty.view.result.current!.rows).toEqual([]));
    const failing = setUp();
    failing.engine.calculationOrder.mockRejectedValueOnce(new Error('gone'));
    act(() => failing.view.result.current!.setOpen(true));
    await waitFor(() => expect(failing.view.result.current!.rows).toEqual([]));
    expect(debugLog).toHaveBeenCalledWith('[pdf] calculation-order-failed');
  });
});
