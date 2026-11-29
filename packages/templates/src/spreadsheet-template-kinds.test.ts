import { describe, expect, it } from 'vitest';
import { PLAN_TEMPLATE_KINDS, isSpreadsheetPlanTemplate } from './plan-template-catalogue';
import {
  SPREADSHEET_TEMPLATE_KINDS,
  isSpreadsheetTemplateKind,
} from './spreadsheet-template-kinds';

// docs/specs/029-sheets/templates.md "The templates"
describe('SPREADSHEET_TEMPLATE_KINDS', () => {
  it('names every Plan template of Sheets alone, in the catalogue’s order', () => {
    expect([...SPREADSHEET_TEMPLATE_KINDS]).toEqual(
      PLAN_TEMPLATE_KINDS.filter(isSpreadsheetPlanTemplate),
    );
  });

  it('reads any other value as no spreadsheet template', () => {
    expect(isSpreadsheetTemplateKind('invoice')).toBe(true);
    for (const v of ['kanban', 'threat-model', 'blank', null])
      expect(isSpreadsheetTemplateKind(v)).toBe(false);
  });
});
