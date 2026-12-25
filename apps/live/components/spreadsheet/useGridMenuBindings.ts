'use client';

// The open sheet's menu bindings (docs/specs/029-sheets/surface.md "Menu bar", "Context menus"): the grid's actions and
// clipboard, its selection and the active cell's look, put to the menus' items and published up to the title row,
// with the sheet bar's Insert › Sheet; the grid's own context menus run the same bindings.
import { readWorkbook } from '@/components/sheets/read-workbook';
import {
  gridMenuOutline,
  gridOffice,
  sheetBarBindings,
  type GridOffice,
} from '@/lib/spreadsheet/spreadsheet-menu-bindings';
import { useMemo } from 'react';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import {
  filterRangeFor,
  filterShownFor,
  unmergeRange,
  type Grid,
  type GridRange,
  type MergeMode,
  type SheetLayout,
} from '@livedoc/sheets';
import { useOpenHyperlink } from '@/hooks/sheets/useOpenHyperlink';
import { recentFormatCodes } from '@/lib/spreadsheet/recent-formats';
import { useSheetController } from '@/components/sheets/sheet-controller';
import type { SheetActions } from '@/components/sheets/useSheetActions';
import { useSheetClipboard } from '@/components/sheets/useSheetClipboard';
import { usePublishedBindings } from './office-bindings-channel';
import { useBorderLine } from './border-line-context';
import { useSheetBarActionsContext } from './useSheetBarActions';
import { useFindReplace } from './find-replace-state';
import { changeViewTitles } from '@/components/sheets/filter-view-menu';
import { readSheetLine } from '@/components/sheets/sheet-cell-speech';

/** The dialogs the open sheet hosts that its menu items open, and the merge that asks first (useMergeDialog). */
// Why Create a Filter is dimmed: its range would overlap a table, the selection not inside it (data-tools.md, D481).
function createFilterNote(layout: SheetLayout, range: GridRange, grid: Grid): string | null {
  if (layout.filter || !layout.tables?.length) return null;
  const plan = filterRangeFor(layout, range, grid);
  return 'note' in plan ? plan.note : null;
}

export type GridDialogs = {
  openCustomFormat: () => void;
  openCustomCurrency: () => void;
  openCustomDateTime: () => void;
  merge: (mode: MergeMode) => void;
  openCustomAngle: () => void;
  openSortRange: () => void;
};

export function useGridMenuBindings(
  actions: SheetActions,
  dialogs: GridDialogs,
  // The side panels' menu items (spreadsheet-panels.ts), bound by useOfficePanels.
  panelActions: OfficeActions = {},
): GridOffice {
  const c = useSheetController();
  const [borderLine, chooseBorderLine] = useBorderLine();
  const clip = useSheetClipboard();
  const bar = useSheetBarActionsContext();
  const { selection, sheet } = c;
  const { layout } = sheet;
  const range = selection.ranges[selection.ranges.length - 1]!;
  const openLink = useOpenHyperlink();
  const link = readWorkbook(c.version, () =>
    c.workbook.webLinkOf(sheet.id, selection.active.r, selection.active.c),
  );
  // One pass over the open sheet's cells per change of it (D194).
  const recentCodes = useMemo(() => recentFormatCodes(sheet.cells.values()), [sheet]);
  const office = gridOffice({
    canWrite: c.canEdit,
    canShape: c.canShape,
    range,
    active: selection.active,
    rows: layout.rows.length,
    cols: layout.cols.length,
    format: actions.activeFormat(),
    frozenRows: layout.frozenRows ?? 0,
    frozenCols: layout.frozenCols ?? 0,
    showGrid: layout.showGrid !== false,
    // Remove Filter while the filter it acts on is on: the table's inside a table, else the sheet's (D481).
    filtered: filterShownFor(layout, range),
    filterNote: createFilterNote(layout, range, c.grid),
    outline: gridMenuOutline(c.viewLayout, range),
    link,
    recentCodes,
    merged: unmergeRange(sheet, range) !== null,
    painting: !!c.rules.paint,
    borderLine,
    chooseBorderLine,
    theme: c.workbook.theme,
    act: {
      ...actions,
      cut: () => clip.copyNow(true),
      copy: () => clip.copyNow(false),
      paste: () => void clip.pasteNow(),
      pasteSpecial: (mode) => void clip.pasteSpecial(mode),
      hide: (axis) => actions.hide(axis, true),
      resize: (axis, from, to) => c.setMenu({ kind: 'resize', axis, from, to }),
      openLink,
      openCustomFormat: dialogs.openCustomFormat,
      openCustomCurrency: dialogs.openCustomCurrency,
      openCustomDateTime: dialogs.openCustomDateTime,
      merge: dialogs.merge,
      openCustomAngle: dialogs.openCustomAngle,
      openSortRange: dialogs.openSortRange,
    },
  });
  // Edit › Find and Replace, anyone's: a Viewer's dialog finds only (data-tools.md "Find and replace").
  const findReplace = useFindReplace();
  // Emptied first, so a second press on the same cell is said again (grid-and-editing.md "Accessibility").
  const readLine = (axis: 'r' | 'c') => {
    const said = readSheetLine(c, axis, c.selectionNow().active);
    c.announce('');
    requestAnimationFrame(() => c.announce(said));
  };
  const published = {
    ...office,
    filterViews: changeViewTitles(layout, c.filterViews.open),
    actions: {
      ...office.actions,
      ...sheetBarBindings(bar),
      ...panelActions,
      ...(findReplace ? { 'find-and-replace': { run: () => findReplace.openWith() } } : {}),
      // The Accessibility menu's Read Row and Read Column (settings.md "Accessibility settings", D576), as their keys.
      'read-row': { run: () => readLine('r') },
      'read-column': { run: () => readLine('c') },
    },
  };
  usePublishedBindings(published);
  return published;
}
