import type { DashboardContent, Tab } from '@livedoc/document';
import { describe, expect, it } from 'vitest';
import {
  repointTab,
  splitFormConnections,
  staleReference,
  type SplitTargets,
} from './sheet-migration-repoint';

// docs/specs/029-sheets/migration.md "Re-pointing": what names a moved sheet or a Sheet tab that went names the
// spreadsheet; what names a sheet that did not move stays as it was.

const to: SplitTargets = {
  spreadsheetId: 'sp',
  moved: new Set(['movedSheet']),
  sheetTabs: new Set(['sheetTab']),
};
const range = { r1: 'r1', c1: 'c1', r2: 'r2', c2: 'c2' };
const chart = (id: string, sheetId: string, anchored = false) => ({
  id,
  type: 'shape',
  shape: 'bar-chart',
  x: 0,
  y: 0,
  width: 300,
  height: 200,
  chartSource: { sheetId, range },
  ...(anchored ? { sheetAnchor: { x: 1, y: 1 } } : {}),
});
const dashboard = (contents: DashboardContent[], elements: unknown[] = []): Tab =>
  ({
    id: 'd',
    name: 'Overview',
    kind: 'dashboard',
    opensIn: 'plan',
    elements,
    dashboard: {
      rows: [
        {
          id: 'row',
          height: 320,
          slots: contents.map((content, i) => ({ id: `s${i}`, span: 4, content })),
        },
      ],
    },
  }) as Tab;
const contents = (tab: Tab) => tab.dashboard!.rows.flatMap((r) => r.slots.map((s) => s.content));

describe('repointTab', () => {
  it('shows the spreadsheet where a slot showed a Sheet tab that went', () => {
    const tab = dashboard([
      { type: 'tab', tabId: 'sheetTab', of: 'sheet' },
      { type: 'tab', tabId: 'board' },
    ]);
    expect(contents(repointTab(tab, to))).toEqual([
      { type: 'spreadsheet', documentId: 'sp' },
      { type: 'tab', tabId: 'board' },
    ]);
  });

  it('names the spreadsheet on a figure, summary or trend of a moved sheet, same cells', () => {
    const figure = {
      type: 'sheet-metric',
      metric: 'figure',
      sheetId: 'movedSheet',
      cell: { r: 'rowa1', c: 'cola1' },
    } as const;
    const left = {
      type: 'sheet-metric',
      metric: 'trend',
      sheetId: 'leftSheet',
      col: 'cola1',
    } as const;
    expect(contents(repointTab(dashboard([figure, left]), to))).toEqual([
      { ...figure, documentId: 'sp' },
      left,
    ]);
  });

  it('turns a chart slot of a moved sheet into a Sheet Chart from the spreadsheet, the element gone', () => {
    const tab = dashboard(
      [
        { type: 'element', elementId: 'c-moved' },
        { type: 'element', elementId: 'c-left' },
      ],
      [chart('c-moved', 'movedSheet'), chart('c-left', 'leftSheet')],
    );
    const next = repointTab(tab, to);
    expect(contents(next)).toEqual([
      { type: 'sheet-chart', documentId: 'sp', sheetId: 'movedSheet', range, chartType: 'column' },
      { type: 'element', elementId: 'c-left' },
    ]);
    expect(next.elements.map((e) => e.id)).toEqual(['c-left']);
  });

  it('answers into the spreadsheet a form that answered into a moved sheet', () => {
    const form = (sheetId: string) =>
      ({
        id: 'f',
        name: 'Signup',
        kind: 'form',
        elements: [],
        form: { sections: [], sheet: { tabId: 't', sheetId } },
      }) as unknown as Tab;
    expect(repointTab(form('movedSheet'), to).form?.sheet).toEqual({
      documentId: 'sp',
      sheetId: 'movedSheet',
    });
    expect(repointTab(form('leftSheet'), to).form?.sheet).toEqual({
      tabId: 't',
      sheetId: 'leftSheet',
    });
  });

  it('answers the same tab when nothing in it names what moved', () => {
    const tab = dashboard([{ type: 'tab', tabId: 'board' }]);
    expect(repointTab(tab, to)).toBe(tab);
    const board = { id: 'b', name: 'Board', elements: [chart('x', 'movedSheet')] } as Tab;
    expect(repointTab(board, to)).toBe(board);
  });
});

describe('splitFormConnections', () => {
  it('keeps a connection for each form answering into a moved sheet', () => {
    const tabs = [
      { id: 'f1', form: { sheet: { tabId: 't', sheetId: 'movedSheet' } } },
      { id: 'f2', form: { sheet: { tabId: 't', sheetId: 'leftSheet' } } },
      { id: 'f3', form: { sheet: { documentId: 'other', sheetId: 'movedSheet' } } },
      { id: 'b' },
    ] as unknown as Tab[];
    expect(splitFormConnections(tabs, 'doc', to.moved)).toEqual([
      { documentId: 'doc', tabId: 'f1', sheetId: 'movedSheet' },
    ]);
  });
});

describe('staleReference', () => {
  it('names a slot or form still naming what moved, and nothing once re-pointed', () => {
    const tab = dashboard([
      { type: 'tab', tabId: 'board' },
      { type: 'tab', tabId: 'sheetTab' },
    ]);
    expect(staleReference(tab, to)).toBe('slot=s1');
    expect(staleReference(repointTab(tab, to), to)).toBeNull();
    const charted = dashboard([{ type: 'element', elementId: 'c' }], [chart('c', 'movedSheet')]);
    expect(staleReference(charted, to)).toBe('slot=s0');
    const form = {
      id: 'f',
      form: { sheet: { tabId: 't', sheetId: 'movedSheet' } },
    } as unknown as Tab;
    expect(staleReference(form, to)).toBe('form=f');
  });
});
