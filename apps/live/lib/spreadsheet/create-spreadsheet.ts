// A new spreadsheet of one sheet, stored where its maker says (docs/specs/029-sheets/plan-links.md "Starts and tours", "Form
// responses"): in the place asked for, else the person's default folder for a spreadsheet. Light, so the editor's
// first load carries it; the starts that fill one (makeSpreadsheet) load with the engine on demand.
import { creationIntentOf, type CreationIntent } from '@livedoc/api-schema';
import type { SheetJson } from '@livedoc/sheets';
import { makeDocument } from '@/lib/new-document/make-document';
import type { SaveLocationId } from '@/lib/save-locations';
import { newSheetTab, workbookMadeHere } from './spreadsheet-document';

/** A spreadsheet's longest name (the api's cap on a document's). */
export const SPREADSHEET_NAME_MAX = 80;

/** Where a new spreadsheet goes: a folder the person keeps, or (none) their default folder for a spreadsheet. */
export type SpreadsheetPlace = { folderId?: string };

/** One sheet of a new spreadsheet, as the api takes it. */
export type NewSpreadsheetSheet = Pick<SheetJson, 'id' | 'title' | 'layout'> &
  Partial<Pick<SheetJson, 'cells'>>;

/** The placement a create carries: the folder asked for, else the spreadsheet's kind for the default folder. */
export function placementOf(
  place: SpreadsheetPlace,
  tab: ReturnType<typeof newSheetTab>,
): { folderId: string } | { intent: CreationIntent } {
  return place.folderId !== undefined
    ? { folderId: place.folderId }
    : { intent: creationIntentOf(tab) };
}

/** A spreadsheet of `sheet` alone, named `name` (cut to the api's cap): its id once it is stored `where`. */
export async function createSpreadsheet(
  ownerId: string,
  {
    name,
    sheet,
    place,
    where,
  }: {
    name: string;
    sheet: NewSpreadsheetSheet;
    place: SpreadsheetPlace;
    where: SaveLocationId;
  },
): Promise<string> {
  const documentId = crypto.randomUUID();
  const tabId = crypto.randomUUID();
  const tab = newSheetTab(tabId, sheet.title);
  await makeDocument(
    ownerId,
    {
      id: documentId,
      name: name.slice(0, SPREADSHEET_NAME_MAX),
      tabs: [tab],
      sheets: [
        {
          id: sheet.id,
          tabId,
          title: sheet.title,
          layout: sheet.layout,
          ...(sheet.cells ? { cells: sheet.cells } : {}),
        },
      ],
      workbook: workbookMadeHere(),
      ...placementOf(place, tab),
    },
    where,
  );
  return documentId;
}
