'use client';

// Insert › Function and the toolbar's Functions in a spreadsheet (docs/specs/029-sheets/inserted-objects.md
// "Functions", D806): a function chosen goes into the open edit at its caret (with `=` into an empty one), or starts
// where the Sheet's Σ starts one; nothing is saved until the edit is. A writer's: an Editor's and a Participant's.
import { useMemo } from 'react';
import { useLatest } from '@/hooks/ui/useLatest';
import { insertFunction } from '@/components/sheets/insert-function';
import type { SheetController } from '@/components/sheets/sheet-controller';
import type { FormulaInput } from '@/components/sheets/useFormulaInput';
import type { SheetActions } from '@/components/sheets/useSheetActions';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { FUNCTION_ITEMS } from '@/lib/spreadsheet/spreadsheet-function-menu';
import { track } from '@/lib/telemetry';
import { openEditBox } from './open-edit-box';

export function useSpreadsheetFunctions(
  c: SheetController,
  input: FormulaInput,
  actions: SheetActions,
): OfficeActions {
  const start = (name: string) => {
    const editing = c.editing;
    if (editing) {
      input.insertText(editing.draft === '' ? `=${name}(` : `${name}(`);
      // The menu took the keys: the edit takes them back after what went in.
      requestAnimationFrame(() => openEditBox(c.sheet.id, editing.origin === 'bar')?.focus());
    } else insertFunction(c, actions, name);
    track('Spreadsheet', 'Added', 'Function');
    debugLog(
      `[sheets] function started sheet=${c.sheet.id} fn=${name} into=${editing ? 'edit' : 'cell'}`,
    );
  };
  const run = useLatest(start);
  return useMemo(
    (): OfficeActions =>
      c.canEdit
        ? Object.fromEntries(
            Object.entries(FUNCTION_ITEMS).map(([id, name]) => [
              id,
              { run: () => run.current(name) },
            ]),
          )
        : {},
    [c.canEdit, run],
  );
}
