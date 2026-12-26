// Who may name a spreadsheet's cards' document (docs/specs/029-sheets/plan-links.md "Who names the cards' document"):
// whoever saves it, and only one they may open themselves. Asked wherever a workbook's settings come in: the settings
// route, a create, a copy and a restored version. One already named stays for those it works for, whoever saves next.
import type { WorkbookSettings } from '@livedoc/sheets';
import type { RouteContext } from './context';
import { sheetCaller } from './sheet-route-kit';
import { ownAccess } from './spreadsheet-cards';

/** Whether the caller, as themselves alone, may open the whole of `cardsDocument`. */
export async function mayNameCardsDocument(
  ctx: RouteContext,
  cardsDocument: string,
): Promise<boolean> {
  const caller = await sheetCaller(ownAccess(ctx), cardsDocument, 'read');
  const may = !(caller instanceof Response) && !caller.scopeTab;
  if (!may) console.info(`[workbook] cards document refused document=${cardsDocument}`);
  return may;
}

/** The settings, naming the cards' document only when the caller may open it: for a spreadsheet being made. */
export async function settingsToMake(
  ctx: RouteContext,
  settings: WorkbookSettings,
): Promise<WorkbookSettings> {
  const { cardsDocument, ...rest } = settings;
  if (cardsDocument === undefined || (await mayNameCardsDocument(ctx, cardsDocument)))
    return settings;
  return rest;
}
