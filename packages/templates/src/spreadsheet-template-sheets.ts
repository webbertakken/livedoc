// Which sheet template a spreadsheet template is made from (docs/specs/029-sheets/templates.md "The templates"):
// names only, so a template picker and New Document route one without loading the engine.
import { TEMPLATE_START_SHEETS, type SheetTemplateId } from '@livedoc/sheets';
import { isSpreadsheetTemplateKind } from './spreadsheet-template-kinds';

/**
 * The sheet template a spreadsheet template is made from; undefined for any other template: Blank Spreadsheet, and a
 * Diagram template with a companion sheet (its start names a sheet template too, but it makes a drawing).
 */
export function sheetTemplateOfKind(kind: unknown): SheetTemplateId | undefined {
  return isSpreadsheetTemplateKind(kind) && Object.hasOwn(TEMPLATE_START_SHEETS, kind)
    ? TEMPLATE_START_SHEETS[kind as keyof typeof TEMPLATE_START_SHEETS]
    : undefined;
}
