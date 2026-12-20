// @vitest-environment jsdom
// building-fields.md "Tab order and calculation order": Format > Tab order ▸ sets the order of the selection's page,
// else the page in view, one step of undo, checked as the page has it; Show tab order and ⇧N show the numbers.
import { act, renderHook } from '@testing-library/react';
import { useState, type KeyboardEvent } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PageName, PdfLiveChanges, type PageField } from '@livedoc/pdf-documents';
import { pageField } from '@/lib/testing/page-field';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { INSERT_FIELD, PREPARE_FIELDS, SHOW_TAB_ORDER } from './pdf-menus';
import { usePdfFieldBuilding } from './usePdfFieldBuilding';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
afterEach(() => vi.clearAllMocks());

const PAGES = [{ name: PageName.ofObject(4) }, { name: PageName.ofObject(9) }];
const ROWS = 'tab-order-order-by-rows';
const COLUMNS = 'tab-order-order-by-columns';

function setUp(fileFields: readonly (readonly PageField[])[] = []) {
  const doc = PdfLiveChanges.load();
  const steps: string[] = [];
  const view = renderHook(() => {
    const [on, setOn] = useState(false);
    return usePdfFieldBuilding({
      live: {
        doc,
        pages: PAGES,
        undo: {
          step: (place, act) => {
            steps.push(place.page);
            return act();
          },
        },
      },
      offered: true,
      on,
      setOn,
      fileFields,
      pageInView: 1,
    });
  });
  const run = (id: string) => act(() => view.result.current.actions[id]!.run());
  return { doc, view, run, steps };
}

const shiftN = (): KeyboardEvent<HTMLElement> =>
  ({
    key: 'N',
    shiftKey: true,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    target: document.body,
    preventDefault: () => {},
  }) as unknown as KeyboardEvent<HTMLElement>;

describe('the tab order while building', () => {
  it('is offered only while building', () => {
    const { view, run } = setUp();
    expect(view.result.current.actions[ROWS]).toBeUndefined();
    run(PREPARE_FIELDS);
    expect(view.result.current.actions[ROWS]).toMatchObject({ checked: false });
  });

  it('sets the page in view’s order, one step of undo, checked as it has it', () => {
    const { doc, view, run, steps } = setUp();
    run(PREPARE_FIELDS);
    run(COLUMNS);
    expect(PdfLiveChanges.pageTabs(doc)).toEqual(new Map([[PAGES[1]!.name, 'columns']]));
    expect(steps).toEqual([PAGES[1]!.name]);
    expect(view.result.current.actions[COLUMNS]!.checked).toBe(true);
    expect(view.result.current.actions[ROWS]!.checked).toBe(false);
    expect(track).toHaveBeenCalledWith('Pdf', 'Reordered', 'TabOrder');
    expect(debugLog).toHaveBeenCalledWith('[pdf] tab-order-set by=columns page=2');
    // The order it has already: nothing written.
    run(COLUMNS);
    expect(steps).toHaveLength(1);
  });

  it('sets the selection’s page in place of the page in view', () => {
    const { doc, view, run } = setUp();
    run(INSERT_FIELD.text);
    act(() => view.result.current.building!.onMake(0, [72, 600, 216, 622]));
    expect(view.result.current.building!.picked).toHaveLength(1);
    run(ROWS);
    expect(PdfLiveChanges.pageTabs(doc)).toEqual(new Map([[PAGES[0]!.name, 'rows']]));
  });

  it('shows the numbers by Show tab order and ⇧N, only while building', () => {
    const { view, run } = setUp();
    expect(view.result.current.onKey(shiftN())).toBe(false);
    run(PREPARE_FIELDS);
    run(SHOW_TAB_ORDER);
    expect(view.result.current.building!.numbered).toBe(true);
    expect(view.result.current.actions[SHOW_TAB_ORDER]!.checked).toBe(true);
    act(() => {
      expect(view.result.current.onKey(shiftN())).toBe(true);
    });
    expect(view.result.current.building!.numbered).toBe(false);
    expect(debugLog).toHaveBeenCalledWith('[pdf] tab-order-shown state=off');
  });
});

// building-fields.md "Tab order and calculation order": By hand.
describe('a field moved by hand', () => {
  it('sets its page’s order by hand, one step of undo, offered only while building', () => {
    const { doc, view, run, steps } = setUp([
      [pageField({ name: 'a' }), pageField({ name: 'b' })],
      [],
    ]);
    expect(view.result.current.reorder).toBeNull();
    run(PREPARE_FIELDS);
    const reorder = view.result.current.reorder!;
    expect(reorder.can({ name: 'b', page: 0 }, 'up')).toBe(true);
    expect(reorder.can({ name: 'a', page: 0 }, 'up')).toBe(false);
    act(() => reorder.move({ name: 'b', page: 0 }, 'up'));
    expect(PdfLiveChanges.pageTabs(doc)).toEqual(
      new Map([[PAGES[0]!.name, { hand: ['b#0', 'a#0'] }]]),
    );
    expect(steps).toEqual([PAGES[0]!.name]);
    expect(debugLog).toHaveBeenCalledWith('[pdf] tab-order-set by=hand page=1');
    // No Order by item is checked for an order by hand.
    expect(view.result.current.actions[ROWS]!.checked).toBe(false);
  });
});
