// @vitest-environment jsdom
// A cell's edit history (docs/specs/029-sheets/review.md "A cell's edit history"): Show Edit History opens a card at
// the active cell, newest step first, ◀ and ▶ (and ← →) between the steps, each step's writer, time and what it left
// (D556), the oldest of a trimmed history saying so (D555), each announced (D557); Escape or a press elsewhere closes
// it. An Editor's, on a spreadsheet in LiveDoc, never on a tab-scoped link.
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SheetCellHistoryDto } from '@livedoc/api-schema';
import {
  makeSheet,
  renderSheet,
  stubResizeObserver,
  type SheetHarness,
} from '@/components/sheets/sheet-ui-test-utils';
import type { SheetsScope } from '@/lib/api/sheets';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { EDIT_HISTORY_COPY } from './SpreadsheetEditHistoryCard';
import { SHOW_EDIT_HISTORY, useSpreadsheetEditHistory } from './useSpreadsheetEditHistory';

const api = vi.hoisted(() => ({ history: vi.fn() }));
vi.mock('@/lib/api/spreadsheet-versions', () => ({ apiReadCellHistory: api.history }));
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
import { track } from '@/lib/telemetry';

beforeAll(stubResizeObserver);
beforeEach(() => {
  vi.mocked(track).mockClear();
  api.history.mockReset();
});
afterEach(cleanup);

const SCOPE: SheetsScope = { ownerId: 'me', documentId: 'D', shareCode: null, tabId: null };
const ADA = { key: 'k', name: 'Ada', color: '#0284c7' };

const HISTORY: SheetCellHistoryDto = {
  steps: [
    {
      at: Date.UTC(2026, 10, 29, 9),
      editor: ADA,
      what: 'format',
      cell: { input: '{"n":2}', format: '{"b":true}', note: null },
    },
    {
      at: Date.UTC(2026, 10, 28, 9),
      editor: ADA,
      what: 'value',
      cell: { input: '{"n":2}', format: null, note: null },
    },
    { at: null, editor: { key: null, name: null, color: null }, what: 'cleared', cell: null },
  ],
  trimmed: true,
};

async function setup(opts: { canShape?: boolean; scope?: SheetsScope; local?: boolean } = {}) {
  const h: SheetHarness = await makeSheet({ rows: 4, cols: 3, cells: { B2: '2' } });
  let actions: OfficeActions = {};
  renderSheet(
    h,
    (p) => {
      const history = useSpreadsheetEditHistory(p.c, {
        scope: opts.scope ?? SCOPE,
        local: opts.local ?? false,
      });
      actions = history.actions;
      return history.card;
    },
    { canEdit: true, ...(opts.canShape === undefined ? {} : { canShape: opts.canShape }) },
  );
  return { h, actions: () => actions };
}

const card = () => screen.getByRole('dialog', { name: EDIT_HISTORY_COPY.title });
const value = () => card().querySelector('[data-edit-history-value]')?.textContent;

describe('a cell’s edit history', () => {
  it('steps back through what each write left, newest first, by its buttons and arrow keys', async () => {
    api.history.mockResolvedValue(HISTORY);
    const { h, actions } = await setup();
    act(() => h.select('B2'));
    act(() => actions()[SHOW_EDIT_HISTORY]!.run());
    expect(card().textContent).toContain(EDIT_HISTORY_COPY.loading);
    expect(await screen.findByText(EDIT_HISTORY_COPY.format)).toBeTruthy();
    expect(api.history).toHaveBeenCalledWith(
      { ownerId: 'me', documentId: 'D', shareCode: null },
      { sheetId: expect.any(String), r: expect.any(String), c: expect.any(String) },
    );
    expect(card().textContent).toContain('Ada');
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: EDIT_HISTORY_COPY.newer }).disabled,
    ).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: EDIT_HISTORY_COPY.older }));
    expect(value()).toBe('2');
    fireEvent.keyDown(card(), { key: 'ArrowLeft' });
    expect(value()).toBe(EDIT_HISTORY_COPY.cleared);
    expect(card().textContent).toContain('Someone');
    // The oldest step of a trimmed history says earlier edits are not kept.
    expect(card().textContent).toContain(EDIT_HISTORY_COPY.trimmed);
    fireEvent.keyDown(card(), { key: 'ArrowRight' });
    expect(value()).toBe('2');
    expect(card().querySelector('[aria-live]')?.textContent).toContain('2, Ada');
    // ▶ to the newest step dims it: the card keeps the keys and stays open.
    const newer = screen.getByRole('button', { name: EDIT_HISTORY_COPY.newer });
    newer.focus();
    fireEvent.click(newer);
    expect(value()).toBe(EDIT_HISTORY_COPY.format);
    expect(document.activeElement).toBe(card());
    expect(track).toHaveBeenCalledWith('Spreadsheet', 'Opened', 'EditHistory');
    fireEvent.keyDown(card(), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('says when a cell has none, and when it cannot be read', async () => {
    api.history.mockResolvedValueOnce({ steps: [], trimmed: false });
    const { actions } = await setup();
    act(() => actions()[SHOW_EDIT_HISTORY]!.run());
    expect(await screen.findAllByText(EDIT_HISTORY_COPY.none)).not.toHaveLength(0);
    fireEvent.blur(card(), { relatedTarget: document.body });
    expect(screen.queryByRole('dialog')).toBeNull();
    api.history.mockRejectedValueOnce(new Error('down'));
    act(() => actions()[SHOW_EDIT_HISTORY]!.run());
    expect(await screen.findAllByText(EDIT_HISTORY_COPY.failed)).not.toHaveLength(0);
  });

  it('is an Editor’s on a spreadsheet in LiveDoc, never on a tab-scoped link', async () => {
    expect((await setup({ canShape: false })).actions()[SHOW_EDIT_HISTORY]).toBeUndefined();
    cleanup();
    expect((await setup({ local: true })).actions()[SHOW_EDIT_HISTORY]).toBeUndefined();
    cleanup();
    const scoped = await setup({ scope: { ...SCOPE, tabId: 't1' } });
    expect(scoped.actions()[SHOW_EDIT_HISTORY]).toBeUndefined();
  });
});
