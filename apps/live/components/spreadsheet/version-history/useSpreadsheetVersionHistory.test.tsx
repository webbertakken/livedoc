// @vitest-environment jsdom
// docs/specs/029-sheets/review.md "Version history": See Version History opens the mode for a spreadsheet stored in
// LiveDoc (dimmed in This Browser, D558), lists the versions with the trimmed line (D555), draws the current workbook
// and each chosen version read only with its sheets as tabs and its changes (D552, D553), reads the list again when the
// room says it changed, and restores one asked once, the restorer's Undo restoring the version taken before (D550).
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  SheetVersionDto,
  SheetVersionListDto,
  SheetVersionReadDto,
} from '@livedoc/api-schema';
import { WorkbookRecord, type SheetJson } from '@livedoc/sheets';
import type { ItemUndoStep } from '@/hooks/plan/item-undo-journal';
import { ApiError } from '@/lib/api/core';
import { sheetVersionsSignal } from '@/lib/spreadsheet/sheet-versions-signal';
import {
  SEE_VERSION_HISTORY,
  TRIMMED_BY_CAP,
  useSpreadsheetVersionHistory,
  VERSION_HISTORY_LOCAL_HINT,
} from './useSpreadsheetVersionHistory';
import { NAME_CURRENT_VERSION, RESTORE_PROTECTED } from './useSpreadsheetVersionWrites';
import { NO_CHANGES_SHOWN, VERSION_SHEET_GONE } from './SpreadsheetVersionView';

const api = vi.hoisted(() => ({
  list: vi.fn(),
  read: vi.fn(),
  base: vi.fn(),
  name: vi.fn(),
  nameCurrent: vi.fn(),
  restore: vi.fn(),
}));
vi.mock('@/lib/api/spreadsheet-versions', () => ({
  apiListSpreadsheetVersions: api.list,
  apiReadSpreadsheetVersion: api.read,
  apiReadVersionBase: api.base,
  apiNameSpreadsheetVersion: api.name,
  apiNameCurrentSpreadsheetVersion: api.nameCurrent,
  apiRestoreSpreadsheetVersion: api.restore,
}));
const tracked = vi.hoisted(() => [] as string[][]);
vi.mock('@/lib/telemetry', () => ({ track: (...args: string[]) => tracked.push(args) }));

afterEach(cleanup);

const scope = { ownerId: 'me', documentId: 'D', shareCode: null };

const sheet = (id: string, title: string): SheetJson => ({
  id,
  tabId: `${id}-tab`,
  title,
  layout: { rows: ['r1', 'r2'], cols: ['c1', 'c2'] },
  cells: [{ r: 'r1', c: 'c1', i: { s: 'Rent' } }],
  rev: 2,
  createdAt: 0,
  updatedAt: 0,
  updatedBy: { id: '', name: 'Someone', color: '#94a3b8' },
});

const version = (id: string, x: Partial<SheetVersionDto> = {}): SheetVersionDto => ({
  id,
  kind: 'named',
  name: 'Agreed',
  takenAt: Date.now(),
  takenBy: null,
  restoredFrom: null,
  editors: [{ key: 'k', name: 'Ada', color: '#0284c7' }],
  ...x,
});

const READ: SheetVersionReadDto = {
  version: version('v1'),
  shape: [
    { id: 'one', tabId: 'one-tab', title: 'Costs' },
    { id: 'two', tabId: 'two-tab', title: 'Gone' },
  ],
  sheets: {
    one: {
      rev: 2,
      cells: [{ r: 'r2', c: 'c2', was: { input: '{"n":7}', format: null, note: null } }],
    },
    two: { rev: 0, gone: true, cells: [] },
  },
  changes: [
    { sheetId: 'one', r: 'r2', c: 'c2', editor: { key: 'k', name: 'Ada', color: '#0284c7' } },
  ],
};

function Harness({
  local = false,
  pushUndo = () => {},
  onClosed = () => {},
}: {
  local?: boolean;
  pushUndo?: (step: ItemUndoStep) => void;
  onClosed?: () => void;
}) {
  const history = useSpreadsheetVersionHistory({
    scope,
    tabId: 'two-tab',
    local,
    onClosed,
    pushUndo,
  });
  const see = history.actions[SEE_VERSION_HISTORY]!;
  const name = history.actions[NAME_CURRENT_VERSION]!;
  return (
    <>
      <button type="button" disabled={see.disabled} onClick={() => see.run()}>
        See Version History
      </button>
      <button type="button" disabled={name.disabled} onClick={() => name.run()}>
        Name Current Version
      </button>
      {see.hint ? <p>{see.hint}</p> : null}
      {history.mode}
    </>
  );
}

const open = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'See Version History' }));
  await screen.findByRole('option', { name: /Agreed/ });
};

describe('useSpreadsheetVersionHistory', () => {
  beforeEach(() => {
    tracked.length = 0;
    const list: SheetVersionListDto = { versions: [version('v1')], trimmed: { at: 1, why: 'cap' } };
    api.list.mockReset().mockResolvedValue(list);
    api.base.mockReset().mockResolvedValue({
      sheets: [sheet('one', 'Costs'), sheet('two', 'Costs 2')],
      workbook: WorkbookRecord.create({ locale: 'en-GB', timeZone: 'Europe/London' }),
    });
    api.read.mockReset().mockResolvedValue(READ);
    api.restore.mockReset();
  });

  it('is dimmed in This Browser, saying why', () => {
    render(<Harness local />);
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'See Version History' }).disabled,
    ).toBe(true);
    expect(
      screen.getByRole<HTMLButtonElement>('button', { name: 'Name Current Version' }).disabled,
    ).toBe(true);
    expect(screen.getByText(VERSION_HISTORY_LOCAL_HINT)).toBeTruthy();
  });

  it('opens on the workbook now at the sheet open in the editor, says its history was trimmed, and counts the opening', async () => {
    render(<Harness />);
    await open();
    expect(api.base).toHaveBeenCalledWith(scope, 'all');
    // The sheet open in the editor first.
    const open2 = await screen.findByRole('tab', { name: 'Costs 2' });
    expect(open2.getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('img', { name: 'Costs 2 · version' })).toBeTruthy();
    expect(screen.getByText(TRIMMED_BY_CAP)).toBeTruthy();
    expect(tracked).toContainEqual(['Spreadsheet', 'Opened', 'VersionHistory']);
  });

  it('draws a chosen version with its sheets as tabs, a changed one dotted, one deleted for good saying so', async () => {
    render(<Harness />);
    await open();
    fireEvent.click(screen.getByRole('option', { name: /Agreed/ }));
    const costs = await screen.findByRole('tab', { name: /Costs/ });
    expect(costs.querySelector('[aria-label="changed"]')).toBeTruthy();
    const img = screen.getByRole<HTMLImageElement>('img', { name: 'Costs · version' });
    const svg = decodeURIComponent(img.src.slice(img.src.indexOf(',') + 1));
    // The cell as it was, and its change in its writer's colour.
    expect(svg).toContain('#0284c7');
    fireEvent.click(screen.getByRole('tab', { name: 'Gone' }));
    expect(screen.getByText(VERSION_SHEET_GONE)).toBeTruthy();
  });

  it('rings each change the keys go to, saying where it is', async () => {
    render(<Harness />);
    await open();
    fireEvent.click(screen.getByRole('option', { name: /Agreed/ }));
    await screen.findByRole('tab', { name: /Costs/ });
    const list = screen.getByRole('listbox');
    fireEvent.keyDown(list, { code: 'KeyN', key: 'n', ctrlKey: true, altKey: true });
    fireEvent.keyDown(list, { code: 'KeyR', key: 'r', ctrlKey: true, altKey: true });
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe('Change 1 of 1, B2'));
    expect(document.querySelector('[data-change-ring]')).toBeTruthy();
  });

  it('reads the list again when the room says the versions changed', async () => {
    render(<Harness />);
    await open();
    api.list.mockResolvedValue({
      versions: [version('v2', { name: 'Later' }), version('v1')],
      trimmed: null,
    });
    act(() => sheetVersionsSignal.emit());
    expect(await screen.findByRole('option', { name: /Later/ })).toBeTruthy();
    expect(screen.queryByText(TRIMMED_BY_CAP)).toBeNull();
  });

  it('restores a version asked once, closing, its Undo restoring the version taken before', async () => {
    const steps: ItemUndoStep[] = [];
    const onClosed = vi.fn();
    api.restore.mockResolvedValue({ version: version('after'), before: version('before') });
    render(<Harness pushUndo={(s) => steps.push(s)} onClosed={onClosed} />);
    await open();
    fireEvent.click(document.querySelectorAll<HTMLElement>('[data-version-actions]')[1]!);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Restore this version' }));
    expect(screen.queryByRole('menuitem', { name: 'Make a copy' })).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: 'Restore' }));
    await waitFor(() => expect(onClosed).toHaveBeenCalled());
    expect(api.restore).toHaveBeenCalledWith(scope, 'v1');
    expect(steps).toHaveLength(1);
    steps[0]!.undo();
    expect(api.restore).toHaveBeenLastCalledWith(scope, 'before');
    steps[0]!.redo();
    expect(api.restore).toHaveBeenLastCalledWith(scope, 'after');
    await waitFor(() => expect(tracked.filter((t) => t[2] === 'VersionRestored')).toHaveLength(3));
  });

  it('says a restore refused for a protected range, the mode staying open', async () => {
    api.restore.mockRejectedValue(
      new ApiError('spreadsheet version restore', 409, 'restore_protected'),
    );
    render(<Harness />);
    await open();
    fireEvent.click(document.querySelectorAll<HTMLElement>('[data-version-actions]')[1]!);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Restore this version' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Restore' }));
    expect((await screen.findByRole('status')).textContent).toBe(RESTORE_PROTECTED);
  });

  it('says there is no change to go to on the current version', async () => {
    render(<Harness />);
    await open();
    await screen.findByRole('tab', { name: 'Costs' });
    const list = screen.getByRole('listbox');
    fireEvent.keyDown(list, { code: 'KeyN', key: 'n', ctrlKey: true, altKey: true });
    fireEvent.keyDown(list, { code: 'KeyR', key: 'r', ctrlKey: true, altKey: true });
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe(NO_CHANGES_SHOWN));
  });
});
