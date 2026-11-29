// A spreadsheet template a replace lands on a tab (docs/specs/029-sheets/templates.md "Agents elsewhere"; the MCP's
// add_tab, the CLI's replace --template): the replace is compiled and checked as any template's, then the tab is
// emptied and made the Dashboard linking a spreadsheet made from the template (`linkSpreadsheet`, the editor's rule).
import { linkSpreadsheet, spreadsheetNameFromTab, type Tab } from '@livedoc/document';
import type { SheetTemplateId } from '@livedoc/sheets';
import { isSpreadsheetTemplateKind, sheetTemplateOfKind, templateKindOf } from '@livedoc/templates';
import {
  isRefusal,
  sheetTemplateName,
  type SpreadsheetMaker,
  type SpreadsheetRefusal,
} from '../linked-spreadsheets/spreadsheet-maker';
import type { ChangesetBody } from './request';

// The name of a blank spreadsheet, as the editor names one.
const UNTITLED_SPREADSHEET = 'Untitled spreadsheet';

/** The sheet template a replace's spreadsheet template starts from (null: Blank Spreadsheet); undefined for any other. */
export function replacedSpreadsheetTemplate(
  body: ChangesetBody,
): SheetTemplateId | null | undefined {
  if (body.kind !== 'replace' || !('template' in body.replace)) return undefined;
  const given = (body.replace as { template: unknown }).template;
  const kind = templateKindOf(given) ?? given;
  if (!isSpreadsheetTemplateKind(kind)) return undefined;
  return sheetTemplateOfKind(kind) ?? null;
}

/**
 * `tab` (the template compiled onto it) emptied and linking a spreadsheet made from `template`, or the refusal. `named`:
 * whether the tab has a name of its own (a stored tab's, or one the replace gives); without one, both are named after
 * the template.
 */
export async function linkTemplateSpreadsheet(
  tab: Tab,
  template: SheetTemplateId | null,
  maker: SpreadsheetMaker,
  named: boolean,
): Promise<Tab | SpreadsheetRefusal> {
  const { dashboard: _dashboard, ...rest } = tab;
  const otherwise = template ? sheetTemplateName(template) : UNTITLED_SPREADSHEET;
  const name = named ? spreadsheetNameFromTab(tab, otherwise) : otherwise;
  const emptied: Tab = { ...rest, name: named ? tab.name : name, elements: [] };
  const made = await maker.make({ tabId: tab.id, template: template ?? undefined, name });
  if (isRefusal(made)) return made;
  const ids = () => crypto.randomUUID();
  const linked = linkSpreadsheet([emptied], { tabId: tab.id }, made, ids);
  // An emptied tab always takes it (linkSpreadsheet refuses only a tab gone or locked, both refused before).
  return linked?.tabs[0] ?? emptied;
}
