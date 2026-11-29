import { describe, expect, it } from 'vitest';
import { PLAN_TABS_TEMPLATE_KINDS, PLAN_TEMPLATE_KINDS } from './plan-template-catalogue';
import {
  SPREADSHEET_TEMPLATE_KINDS,
  isSpreadsheetTemplateKind,
} from './spreadsheet-template-kinds';

// docs/specs/029-sheets/templates.md "The templates"
describe('SPREADSHEET_TEMPLATE_KINDS', () => {
  it('names Plan templates, in the catalogue’s order, none of which sets up tabs', () => {
    expect([...SPREADSHEET_TEMPLATE_KINDS]).toEqual(
      PLAN_TEMPLATE_KINDS.filter(
        (k) => !(PLAN_TABS_TEMPLATE_KINDS as readonly string[]).includes(k),
      ),
    );
  });

  it('reads any other value as no spreadsheet template', () => {
    expect(isSpreadsheetTemplateKind('invoice')).toBe(true);
    for (const v of ['kanban', 'threat-model', 'blank', null])
      expect(isSpreadsheetTemplateKind(v)).toBe(false);
  });
});
