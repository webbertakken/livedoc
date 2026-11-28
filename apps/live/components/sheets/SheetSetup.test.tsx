// @vitest-environment jsdom
// Setup Sheet (docs/specs/029-sheets/sheet.md "Setup Sheet"): a placed sheet awaiting setup shows the card in place
// of its grid; a start and a look are written as one change; Start Blank and Import CSV end setup; no start
// reads Plan cards (C6).
import { act, fireEvent, screen } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ITEM_TYPES, type Item } from '@livedoc/items';
import { track } from '@/lib/telemetry';
import {
  makeSheet,
  renderSheet,
  stubResizeObserver,
  SHEET_ID,
  type SheetHarness,
} from './sheet-ui-test-utils';
import { SheetSetup } from './SheetSetup';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
import { rememberSetupStart } from '@/lib/sheet-seeds';
let plan: unknown;
vi.mock('@/components/plan/PlanContext', () => ({ usePlan: () => plan }));

beforeAll(stubResizeObserver);

const person = { id: 'p', name: 'P', color: '#000000' };
const card = (key: number, title: string, status = 'todo'): Item => ({
  id: `i${key}`,
  type: 'task',
  key,
  rank: 'a',
  fields: { title, status },
  rev: 1,
  createdAt: 0,
  updatedAt: key,
  createdBy: person,
  updatedBy: person,
});

const importCsv = vi.fn();
function show(h: SheetHarness) {
  return renderSheet(h, () => <SheetSetup onImportCsv={importCsv} />, {});
}
const btn = (name: string | RegExp) => screen.getByRole('button', { name });
const radio = (name: string | RegExp) => screen.getByRole('radio', { name });
const sheet = (h: SheetHarness) => h.store.sheet(SHEET_ID)!;

describe('Setup Sheet', () => {
  let h: SheetHarness;
  beforeEach(async () => {
    vi.clearAllMocks();
    plan = undefined;
    h = await makeSheet({ cells: {}, cols: 26 });
    act(() => {
      h.store.write(
        SHEET_ID,
        { kind: 'layout', changes: [{ k: 'options', setupPending: true }] },
        { undoable: false },
      );
    });
  });

  it('fills a start in a look, as one change, and ends setup', async () => {
    show(h);
    expect(screen.getByRole('heading', { name: 'Setup Sheet' })).toBeTruthy();
    // The templates sit under their headings.
    for (const group of ['Money Templates', 'Work Templates', 'People and Life Templates'])
      expect(screen.getByRole('radiogroup', { name: group })).toBeTruthy();
    fireEvent.click(radio(/^Tracker/));
    fireEvent.click(btn('Next: Style'));
    // A template starts on its own Banded look.
    expect(radio(/^Banded/).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(radio(/^Header/));
    fireEvent.click(radio(/^Roomy/));
    fireEvent.click(btn(/Create Sheet/));
    await h.store.settle();
    expect(h.cell('A1')).toMatchObject({ input: { s: 'Project Tracker' }, format: { b: true } });
    expect(h.cell('A4')).toMatchObject({ input: { s: 'Task' }, format: { b: true } });
    expect(sheet(h).layout).toMatchObject({ frozenRows: 4, rowHeight: 36, colWidth: 160 });
    expect(sheet(h).layout.setupPending).toBeUndefined();
    expect(track).toHaveBeenCalledWith('Sheet', 'Created', 'Tracker');
    // Its chart, over its cells, in its accent's palette, not counted as Insert Chart.
    expect(h.placeChart).toHaveBeenCalledWith(
      'column',
      expect.objectContaining({ range: expect.any(Object) }),
      expect.objectContaining({ x: expect.any(Number), y: expect.any(Number) }),
      expect.objectContaining({ palette: 'berry', template: true }),
    );
    expect(h.ctl().selection.active).toEqual({ r: 0, c: 0 });
  });

  it('goes back with nothing lost, and a blank sheet takes sizes but no freeze', async () => {
    show(h);
    fireEvent.click(radio(/Blank/));
    fireEvent.click(btn('Next: Style'));
    expect(screen.queryByRole('switch', { name: /Freeze Header Row/ })).toBeNull();
    fireEvent.click(btn(/Back/));
    expect(radio(/Blank/).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(btn('Next: Style'));
    fireEvent.click(radio(/^Compact/));
    fireEvent.click(btn(/Create Sheet/));
    await h.store.settle();
    expect(sheet(h).cells.size).toBe(0);
    expect(sheet(h).layout).toMatchObject({ colWidth: 100, rowHeight: 24 });
    expect(sheet(h).layout.frozenRows).toBeUndefined();
  });

  it('opens a step in on the start a Start Planning sheet type named', async () => {
    rememberSetupStart(SHEET_ID, 'budget');
    show(h);
    // Straight to Style, the start chosen: one press makes the Budget.
    expect(screen.getByRole('button', { name: /Create Sheet/ })).toBeTruthy();
    expect(radio(/^Banded/).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: /Create Sheet/ }));
    expect(h.value('A1')).toBe('Monthly Budget');
    expect(h.value('E13')).toBe(21);
  });

  it('ends setup with Start Blank, and with Import CSV opening the file picker', async () => {
    show(h);
    fireEvent.click(btn('Start Blank'));
    await h.store.settle();
    expect(sheet(h).layout.setupPending).toBeUndefined();
    expect(track).toHaveBeenLastCalledWith('Sheet', 'Created', 'Blank');
    act(() => {
      h.store.write(
        SHEET_ID,
        { kind: 'layout', changes: [{ k: 'options', setupPending: true }] },
        { undoable: false },
      );
    });
    fireEvent.click(radio(/Import CSV/));
    fireEvent.click(btn('Choose File…'));
    expect(importCsv).toHaveBeenCalledOnce();
    expect(track).toHaveBeenLastCalledWith('Sheet', 'Created', 'Csv');
  });

  it('never offers a start from Plan cards, whatever cards the document has', () => {
    plan = { items: new Map([['i1', card(1, 'Write the brief')]]), types: ITEM_TYPES };
    show(h);
    expect(screen.queryByRole('radio', { name: /Plan Cards/ })).toBeNull();
    expect(
      screen.getByText('Start from a layout, a file or a blank grid.', { exact: false }),
    ).toBeTruthy();
  });
});
