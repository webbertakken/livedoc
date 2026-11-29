'use client';

// The cell menu's Show Edit History (docs/specs/029-sheets/review.md "A cell's edit history"): an Editor's, on a
// spreadsheet stored in LiveDoc and never on a tab-scoped link, as the history's api is. The card opens at the active
// cell (a merged cell's top-left) and reads its history by the cell's row and column ids.
import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import type { SheetCellHistoryDto } from '@livedoc/api-schema';
import { cellEditText, type CellFormat, type CellInput } from '@livedoc/sheets';
import type { SheetController } from '@/components/sheets/sheet-controller';
import { mergeAt } from '@/components/sheets/sheet-geometry';
import type { SheetsScope } from '@/lib/api/sheets';
import { apiReadCellHistory } from '@/lib/api/spreadsheet-versions';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import { cellScreenBox } from '../active-cell-box';
import { SpreadsheetEditHistoryCard } from './SpreadsheetEditHistoryCard';

/** The cell menu's item. */
export const SHOW_EDIT_HISTORY = 'show-edit-history';

type Opened = {
  readonly nonce: number;
  readonly r: number;
  readonly c: number;
  readonly history: SheetCellHistoryDto | null;
  readonly failed: boolean;
};

const parsed = <T,>(text: string | null): T | undefined => {
  if (text === null) return undefined;
  try {
    return JSON.parse(text) as T;
  } catch {
    return undefined;
  }
};

export function useSpreadsheetEditHistory(
  c: SheetController,
  { scope, local }: { scope: SheetsScope; local: boolean },
): { actions: OfficeActions; card: ReactNode } {
  const [opened, setOpened] = useState<Opened | null>(null);
  const asked = useRef(0);
  const { r, c: col } = c.selection.active;
  const merge = mergeAt(c.geometry, r, col);
  const atR = merge ? merge.r1 : r;
  const atC = merge ? merge.c1 : col;
  const offered = c.canShape && !local && scope.tabId === null;
  const { ownerId, documentId, shareCode } = scope;

  const open = useCallback(() => {
    const sheetId = c.sheet.id;
    const rowId = c.sheet.layout.rows[atR];
    const colId = c.sheet.layout.cols[atC];
    if (!rowId || !colId) return;
    const ask = ++asked.current;
    const nonce = Date.now();
    setOpened({ nonce, r: atR, c: atC, history: null, failed: false });
    track('Spreadsheet', 'Opened', 'EditHistory');
    const started = performance.now();
    apiReadCellHistory({ ownerId, documentId, shareCode }, { sheetId, r: rowId, c: colId }).then(
      (history) => {
        if (ask !== asked.current) return;
        setOpened((was) => (was?.nonce === nonce ? { ...was, history } : was));
        debugLog('[sheet-history] edit history shown', {
          steps: history.steps.length,
          trimmed: history.trimmed,
          ms: Math.round(performance.now() - started),
        });
      },
      (error: unknown) => {
        if (ask !== asked.current) return;
        setOpened((was) => (was?.nonce === nonce ? { ...was, failed: true } : was));
        debugLog('[sheet-history] edit history failed', { error: String(error) });
      },
    );
  }, [c.sheet, atR, atC, ownerId, documentId, shareCode]);

  const close = useCallback(
    (toGrid: boolean) => {
      asked.current += 1;
      setOpened(null);
      if (toGrid) c.focusGrid();
    },
    [c],
  );

  const textOf = useCallback(
    (cell: { input: string | null; format: string | null }) =>
      cellEditText(
        { input: parsed<CellInput>(cell.input), format: parsed<CellFormat>(cell.format) },
        c.workbook.ctxFor(c.sheet.id),
        c.locale,
      ),
    [c.workbook, c.sheet.id, c.locale],
  );

  const actions = useMemo(
    (): OfficeActions => (offered ? { [SHOW_EDIT_HISTORY]: { run: open } } : {}),
    [offered, open],
  );

  const card = opened ? (
    <SpreadsheetEditHistoryCard
      key={opened.nonce}
      cell={cellScreenBox(c, opened.r, opened.c)}
      history={opened.history}
      failed={opened.failed}
      textOf={textOf}
      onClose={close}
    />
  ) : null;
  return { actions, card };
}
