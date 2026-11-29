// Sheets made in the browser as a store keeps them (docs/specs/029-sheets/spreadsheet.md "Making a spreadsheet").
import type { SheetCreateRequest } from '@livedoc/api-schema';
import type { SheetJson } from '@livedoc/sheets';

// Who a sheet made in the browser was last changed by: nobody yet.
const MADE_BY = { id: '', name: 'Someone', color: '#94a3b8' };

// Sheets made in the browser as a store keeps them (rev 0, made now, by nobody yet): a new spreadsheet's sheets in
// This Browser. Each create names its id and layout.
export function storedSheets(creates: readonly SheetCreateRequest[], now: number): SheetJson[] {
  return creates.map((c) => ({
    id: c.id!,
    tabId: c.tabId,
    title: c.title,
    layout: c.layout!,
    cells: c.cells ?? [],
    rev: 0,
    createdAt: now,
    updatedAt: now,
    updatedBy: MADE_BY,
  }));
}
