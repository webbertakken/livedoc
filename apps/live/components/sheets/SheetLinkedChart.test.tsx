// @vitest-environment jsdom
// docs/specs/029-sheets/sheet.md "Charts": an Editor's page keeps a chart's last read on its element, for exports and
// thumbnails; never once a formula read another document with this reader's access (imports.md "What the web is asked").
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ShapeElement } from '@livedoc/document';
import { Workbook } from '@livedoc/sheets';
import { SheetsBridgeContext, type SheetsBridge } from '@/hooks/sheets/useSheetsBridge';
import { SheetLinkedChart } from './SheetLinkedChart';

const held = vi.hoisted(() => ({ wb: null as unknown }));
vi.mock('./sheet-store-client', () => ({
  sheetStoreOf: () => ({
    subscribe: () => () => undefined,
    getVersion: () => 1,
    sheet: () => ({ tabId: 't1' }),
    loadTab: async () => undefined,
    workbook: () => held.wb,
  }),
}));

const chart = {
  id: 'c1',
  type: 'shape',
  shape: 'bar-chart',
  x: 0,
  y: 0,
  width: 100,
  height: 100,
  chartSource: { sheetId: 's1', range: { r1: 'r0', c1: 'c0', r2: 'r1', c2: 'c1' } },
} as unknown as ShapeElement;

function drawn(elsewhere: boolean) {
  const wb = new Workbook({ sheets: [], locale: 'en-GB' });
  vi.spyOn(wb, 'readElsewhere').mockReturnValue(elsewhere);
  held.wb = wb;
  const tickElements = vi.fn();
  const bridge = {
    canEdit: true,
    locale: 'en-GB',
    activeTabId: 't1',
    tickElements,
  } as unknown as SheetsBridge;
  render(
    <SheetsBridgeContext.Provider value={bridge}>
      <SheetLinkedChart element={chart}>{() => null}</SheetLinkedChart>
    </SheetsBridgeContext.Provider>,
  );
  return tickElements;
}

vi.mock('@livedoc/sheets', async (real) => ({
  ...(await real<typeof import('@livedoc/sheets')>()),
  sheetChartTable: () => ({ columns: ['Name', 'Pay'], rows: [['Ann', 4100]] }),
}));
vi.mock('@livedoc/document', async (real) => ({
  ...(await real<typeof import('@livedoc/document')>()),
  chartFieldsFromTable: () => ({ pieSlices: [{ label: 'Ann', value: 4100 }] }),
}));

afterEach(cleanup);

describe('SheetLinkedChart', () => {
  it('keeps the last read on the element for an Editor', () => {
    expect(drawn(false)).toHaveBeenCalledTimes(1);
  });

  it('keeps nothing once another document was read', () => {
    expect(drawn(true)).not.toHaveBeenCalled();
  });
});
