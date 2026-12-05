// Σ's start of a function (docs/specs/029-sheets/sheet.md "Toolbar"; inserted-objects.md "Functions", D806): a range of
// more than one cell gets `=NAME(<range>)` in the cell below it, else the active cell's edit opens on `=NAME(`; the
// formula bar's assist takes over, and Enter saves it as typing does.
import { formatRange } from '@livedoc/sheets';
import type { SheetController } from './sheet-controller';
import type { SheetActions } from './useSheetActions';

export function insertFunction(c: SheetController, actions: SheetActions, name: string): void {
  const range = c.selection.ranges[c.selection.ranges.length - 1]!;
  const multi = range.r1 !== range.r2 || range.c1 !== range.c2;
  if (multi && range.r2 + 1 < c.sheet.layout.rows.length) {
    actions.goTo({ r1: range.r2 + 1, c1: range.c1, r2: range.r2 + 1, c2: range.c1 });
    c.setEditing({
      r: range.r2 + 1,
      c: range.c1,
      origin: 'cell',
      draft: `=${name}(${formatRange(range)})`,
    });
    return;
  }
  actions.startEdit('type', `=${name}(`);
}
