// @vitest-environment jsdom
// docs/specs/029-sheets/keyboard-shortcuts.md; surface.md "Menu bar": every built row runs through the shell's layer on
// each platform, the surface's rows pass on to the grid, items show their keys and Ctrl+/ opens the shortcuts dialog.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { useRef } from 'react';
import { WorkbookRecord } from '@livedoc/sheets';
import { catalogueItems, type OfficeActions } from '@/lib/office/office-catalogue';
import { parseShortcut, type KeyStep, type OfficePlatform } from '@/lib/office/shortcut-notation';
import { spreadsheetMenus } from '@/lib/spreadsheet/spreadsheet-menus';
import { SPREADSHEET_SHORTCUTS } from '@/lib/spreadsheet/spreadsheet-shortcuts';
import { createOfficeBindingsChannel } from './office-bindings-channel';
import type { ShowFormulas } from '@/components/sheets/show-formulas';
import { SpreadsheetTitleRow } from './SpreadsheetTitleRow';
import { readScreenReaderSupport } from '@/lib/office/screen-reader-support';
import { useSpreadsheetZoom } from './spreadsheet-zoom';
import { resetSpreadsheetCompact } from './useSpreadsheetCompact';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

const SCOPE = { ownerId: 'o1', documentId: 'd1', shareCode: null };
const NAVIGATOR_PLATFORM: Record<OfficePlatform, string> = {
  pc: 'Win32',
  mac: 'MacIntel',
  chromeos: 'CrOS',
};

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  resetSpreadsheetCompact();
});

function Row({
  channel,
  formulas,
}: {
  channel: ReturnType<typeof createOfficeBindingsChannel>;
  formulas: ShowFormulas;
}) {
  const root = useRef<HTMLDivElement | null>(null);
  const { zoom } = useSpreadsheetZoom();
  return (
    <div ref={root} data-testid="surface">
      <SpreadsheetTitleRow
        scope={SCOPE}
        tabId="t1"
        format="ods"
        settings={WorkbookRecord.create({ locale: 'en-GB', timeZone: 'UTC' }).settings}
        documentName="Budget"
        level="edit"
        history={null}
        channel={channel}
        zoom={zoom}
        formulas={formulas}
        protectedRanges={{ shown: true, toggle: () => {} }}
        onFullScreen={vi.fn()}
        keyScope={root}
        onWorkbook={undefined}
        pushUndo={vi.fn()}
        local={false}
      />
    </div>
  );
}

// The open sheet's items, each a spy, as the grid publishes them through the channel.
function renderOn(platform: OfficePlatform) {
  vi.spyOn(navigator, 'platform', 'get').mockReturnValue(NAVIGATOR_PLATFORM[platform]);
  const channel = createOfficeBindingsChannel();
  const items = catalogueItems(spreadsheetMenus('ods', 'en-GB')).map(({ item }) => item);
  // A row no item names (a border shortcut) runs what the sheet binds under its own id.
  const named = new Set(items.map((item) => item.shortcut));
  const actions: OfficeActions = Object.fromEntries([
    ...items.filter((item) => item.shortcut).map((item) => [item.id, { run: vi.fn() }]),
    // Data holds no item with a shortcut of its own: one bound, so its menu shows.
    ['create-filter-view', { run: vi.fn() }],
    ...SPREADSHEET_SHORTCUTS.filter((row) => !named.has(row.id)).map((row) => [
      row.id,
      { run: vi.fn() },
    ]),
  ]);
  // Show › Formulas is the surface's own, bound in the title row: its toggle is the item's spy.
  const toggle = actions['show-formulas']!.run;
  render(<Row channel={channel} formulas={{ shown: false, toggle }} />);
  act(() => {
    channel.set({
      actions,
      recentCodes: [],
      colours: null,
      fontSize: 10,
      setFontSize: () => {},
      fontFamily: null,
      setFontFamily: () => {},
      borders: null,
    });
  });
  return { actions, items, surface: screen.getByTestId('surface') };
}

const press = (surface: HTMLElement, { mods, code }: KeyStep) =>
  fireEvent.keyDown(surface, {
    code,
    ctrlKey: mods.includes('ctrl'),
    altKey: mods.includes('alt'),
    shiftKey: mods.includes('shift'),
    metaKey: mods.includes('meta'),
  });

const BUILT = SPREADSHEET_SHORTCUTS.filter((row) => row.status === 'built');
// Built rows the shell runs itself rather than through one of the sheet's items.
const SHELL_ROWS = new Set([
  'tool-finder',
  'open',
  'show-common-keyboard-shortcuts',
  // The title row's own mode, whose opening by its keys the e2e proves (spreadsheet-version-history.spec.ts).
  'open-revision-history',
  // The title row's own accessibility settings (settings.md "Accessibility settings"), proven below.
  'screen-reader-support',
  // The title row's own Hide the Menus (surface.md "Layout", D808), proven below.
  'compact-controls',
  'show-or-hide-the-menus',
]);

describe('the spreadsheet shortcut layer', () => {
  it.each(['pc', 'mac', 'chromeos'] as const)(
    "runs every built row's item by each of its ways on %s",
    (platform) => {
      const { actions, items, surface } = renderOn(platform);
      for (const row of BUILT.filter((r) => !SHELL_ROWS.has(r.id) && !r.id.endsWith('-menu'))) {
        const id = items.find((i) => i.shortcut === row.id)?.id ?? row.id;
        const run = actions[id]!.run as ReturnType<typeof vi.fn>;
        for (const way of parseShortcut(row.keys[platform])) {
          run.mockClear();
          // A sequence (Ctrl+Alt+E, C) is pressed step by step; each step is taken.
          for (const step of way.steps)
            expect(press(surface, step), `${row.keys[platform]}`).toBe(false);
          expect(run, `${row.id} by ${row.keys[platform]} on ${platform}`).toHaveBeenCalledTimes(1);
        }
      }
    },
  );

  // keyboard-shortcuts.md "Statuses" (D817): a row Google gives no keys of its own is built by its menu's item, reached
  // from the keyboard as every item is.
  it('finds a built item in the menus for every built row with no keys', () => {
    const items = catalogueItems(spreadsheetMenus('ods', 'en-GB')).map(({ item }) => item);
    const keyless = BUILT.filter((row) =>
      (['pc', 'mac', 'chromeos'] as const).every((p) => parseShortcut(row.keys[p]).length === 0),
    );
    expect(keyless.map((row) => row.id).sort()).toEqual([
      'insert-columns-right',
      'insert-rows-below',
    ]);
    for (const row of keyless)
      expect(items.find((i) => i.id === row.id || i.shortcut === row.id)?.status, row.id).toBe(
        'built',
      );
  });

  it.each(['pc', 'mac', 'chromeos'] as const)(
    "hides the menus and shows them again by each of Hide the Menus' ways on %s",
    (platform) => {
      const { surface } = renderOn(platform);
      for (const row of SPREADSHEET_SHORTCUTS.filter((r) =>
        ['compact-controls', 'show-or-hide-the-menus'].includes(r.id),
      )) {
        for (const way of parseShortcut(row.keys[platform])) {
          for (const step of way.steps) press(surface, step);
          expect(screen.queryByRole('menubar'), row.keys[platform]).toBeNull();
          for (const step of way.steps) press(surface, step);
          expect(screen.getByRole('menubar')).toBeTruthy();
        }
      }
    },
  );

  it.each(['pc', 'mac', 'chromeos'] as const)(
    'opens each menu by its Alt key on %s',
    (platform) => {
      const { surface } = renderOn(platform);
      // The menu bar's menus; the table column menu opens on a table (SheetTablesLayer.test.tsx).
      // The Accessibility menu shows only with screen reader support on (below).
      const menuBar = BUILT.filter(
        (r) =>
          r.id.endsWith('-menu') && r.id !== 'table-column-menu' && r.id !== 'accessibility-menu',
      );
      for (const row of menuBar) {
        // jsdom is not Chrome: the other browsers' way.
        const way = parseShortcut(row.keys[platform]).find((w) => w.browser !== 'chrome')!;
        act(() => {
          press(surface, way.steps[0]!);
        });
        const name = row.action.replace(/ menu$/, '');
        expect(screen.getByRole('menu', { name })).toBeTruthy();
        fireEvent.keyDown(screen.getByRole('menu', { name }), { key: 'Escape' });
      }
    },
  );

  it('turns screen reader support over by Ctrl+Alt+Z (settings.md "Accessibility settings")', () => {
    localStorage.clear();
    const { surface } = renderOn('pc');
    act(() => {
      press(surface, { mods: ['ctrl', 'alt'], code: 'KeyZ' });
    });
    expect(readScreenReaderSupport()).toBe(true);
    // Its menu shows after Help, opened by its Alt key (Alt+Shift+A outside Chrome).
    act(() => {
      press(surface, { mods: ['alt', 'shift'], code: 'KeyA' });
    });
    expect(screen.getByRole('menu', { name: 'Accessibility' })).toBeTruthy();
    localStorage.clear();
  });

  it('opens the tool finder, the file picker and the shortcuts dialog by their keys', () => {
    const { surface } = renderOn('pc');
    const click = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(() => {});
    press(surface, { mods: ['ctrl'], code: 'KeyO' });
    expect(click).toHaveBeenCalledTimes(1);
    press(surface, { mods: ['alt'], code: 'Slash' });
    expect(screen.getByRole('combobox', { name: 'Search the menus' })).toBeTruthy();
    fireEvent.keyDown(screen.getByRole('combobox', { name: 'Search the menus' }), {
      key: 'Escape',
    });
    press(surface, { mods: ['ctrl'], code: 'Slash' });
    const dialog = screen.getByRole('dialog', { name: 'Keyboard shortcuts' });
    // A key the grid hears itself is listed as working, never coming soon.
    const row = within(dialog).getByText('Select column').closest('div')!;
    expect(row.textContent).toContain('Ctrl+Space');
    expect(row.textContent).not.toMatch(/coming soon/i);
    expect(within(dialog).getByText('Fill range').textContent).not.toMatch(/coming soon/i);
    expect(within(dialog).getByText(/^Save/).textContent).not.toMatch(/coming soon/i);
    expect(within(dialog).getByText(/^Collapse an expanded array formula/).textContent).not.toMatch(
      /coming soon/i,
    );
    // A row still specified (the drawing editor is plan 0020 Phase 11's) says so.
    expect(within(dialog).getByText(/^Close drawing editor/).textContent).toMatch(/coming soon/i);
  });

  it("leaves the surface's keys to the grid and the editor: nothing runs, nothing is prevented", () => {
    const { actions, surface } = renderOn('pc');
    for (const [code, mods] of [
      ['KeyZ', ['ctrl']],
      ['KeyY', ['ctrl']],
      ['KeyV', ['ctrl', 'shift']],
      ['KeyH', ['ctrl']],
    ] as const)
      expect(press(surface, { mods: [...mods], code })).toBe(true);
    for (const id of ['undo', 'redo', 'paste-values-only', 'find-and-replace'])
      expect(actions[id]!.run).not.toHaveBeenCalled();
  });

  it('shows each item its keys: Edit › Undo and Copy', () => {
    renderOn('pc');
    fireEvent.click(within(screen.getByRole('menubar')).getByRole('menuitem', { name: 'Edit' }));
    expect(screen.getByRole('menuitem', { name: /^Undo/ }).textContent).toContain('Ctrl+Z');
    expect(screen.getByRole('menuitem', { name: /^Copy/ }).textContent).toContain('Ctrl+C');
  });
});
