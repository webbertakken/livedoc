// docs/specs/029-sheets/plan-links.md "Starts and tours": a spreadsheet Plan makes is linked by a Spreadsheet slot,
// in the Dashboard's slot, by the empty tab made a Dashboard, or by a new Dashboard after a tab with something on it.
import { describe, expect, it } from 'vitest';
import { createShape, readDashboard, type Tab } from './index';
import { linkSpreadsheet, spreadsheetNameFromTab } from './spreadsheet-link';

const made = { documentId: 'doc-s', name: 'Budget' };
const ids = () => {
  let n = 0;
  return () => `id${n++}`;
};
const slotsOf = (tab: Tab) => readDashboard(tab.dashboard)!.rows.flatMap((r) => r.slots);

const empty: Tab = { id: 't1', name: 'Tab 2', elements: [] };
const dashboard: Tab = {
  id: 'd1',
  name: 'Overview',
  elements: [],
  kind: 'dashboard',
  opensIn: 'plan',
  dashboard: {
    rows: [
      {
        id: 'r1',
        height: 300,
        slots: [
          { id: 's1', span: 6, content: { type: 'note', title: 'N', text: '' } },
          { id: 's2', span: 6 },
        ],
      },
    ],
  },
};

describe('linkSpreadsheet', () => {
  it('makes an empty tab a Dashboard of one row filling the page, named after the spreadsheet', () => {
    const out = linkSpreadsheet([empty], { tabId: 't1' }, made, ids())!;
    const [tab] = out.tabs;
    expect(tab).toMatchObject({ id: 't1', name: 'Budget', kind: 'dashboard', opensIn: 'plan' });
    expect(readDashboard(tab!.dashboard)!.rows).toEqual([
      {
        id: 'id0',
        height: expect.any(Number),
        fill: true,
        slots: [{ id: 'id1', span: 12, content: { type: 'spreadsheet', documentId: 'doc-s' } }],
      },
    ]);
    expect(out).toMatchObject({ open: 't1', madeDashboard: true });
  });

  it('keeps a name someone gave the tab', () => {
    const out = linkSpreadsheet([{ ...empty, name: 'Costs' }], { tabId: 't1' }, made, ids())!;
    expect(out.tabs[0]!.name).toBe('Costs');
  });

  it('fills the Dashboard slot asked for, else the first empty one, adding no tab', () => {
    const asked = linkSpreadsheet([dashboard], { tabId: 'd1', slotId: 's1' }, made, ids())!;
    expect(asked.tabs).toHaveLength(1);
    expect(slotsOf(asked.tabs[0]!)[0]!.content).toEqual({
      type: 'spreadsheet',
      documentId: 'doc-s',
    });
    expect(asked).toMatchObject({ open: 'd1', madeDashboard: false });
    const first = linkSpreadsheet([dashboard], { tabId: 'd1' }, made, ids())!;
    expect(slotsOf(first.tabs[0]!).map((s) => s.content?.type)).toEqual(['note', 'spreadsheet']);
  });

  it('adds a row when every slot is full', () => {
    const full = linkSpreadsheet([dashboard], { tabId: 'd1', slotId: 's2' }, made, ids())!.tabs[0]!;
    const out = linkSpreadsheet([full], { tabId: 'd1' }, { ...made, documentId: 'doc-2' }, ids())!;
    const rows = readDashboard(out.tabs[0]!.dashboard)!.rows;
    expect(rows).toHaveLength(2);
    expect(rows[1]!.slots[0]!.content).toEqual({ type: 'spreadsheet', documentId: 'doc-2' });
  });

  it('adds a Dashboard after a tab with something on it, and opens it', () => {
    const board: Tab = {
      id: 'b1',
      name: 'Kanban',
      kind: 'board',
      opensIn: 'plan',
      elements: [createShape('plan-board', 0, 0)],
    };
    const other: Tab = { id: 'z', name: 'Z', elements: [] };
    const out = linkSpreadsheet([board, other], { tabId: 'b1' }, made, ids())!;
    expect(out.tabs.map((t) => t.id)).toEqual(['b1', out.open, 'z']);
    expect(out.tabs[0]).toBe(board);
    expect(out.tabs[1]).toMatchObject({ name: 'Budget', kind: 'dashboard', elements: [] });
    expect(slotsOf(out.tabs[1]!)[0]!.content).toEqual({ type: 'spreadsheet', documentId: 'doc-s' });
    expect(out).toMatchObject({ open: 'id2', madeDashboard: true });
  });

  it('links nothing on a tab gone or locked', () => {
    expect(linkSpreadsheet([empty], { tabId: 'gone' }, made, ids())).toBeNull();
    expect(linkSpreadsheet([{ ...empty, locked: true }], { tabId: 't1' }, made, ids())).toBeNull();
  });
});

describe('spreadsheetNameFromTab', () => {
  it('takes the tab’s own name, else the one given; never a default’s or a Dashboard’s', () => {
    expect(spreadsheetNameFromTab({ ...empty, name: ' Costs ' }, 'Budget')).toBe('Costs');
    expect(spreadsheetNameFromTab(empty, 'Budget')).toBe('Budget');
    expect(spreadsheetNameFromTab(dashboard, 'Budget')).toBe('Budget');
    expect(spreadsheetNameFromTab(undefined, 'Budget')).toBe('Budget');
  });
});
