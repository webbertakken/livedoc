import { describe, expect, it } from 'vitest';
import { spreadsheetTemplateSheet } from './spreadsheet-template-seed';
import { sheetTemplateOfKind } from './spreadsheet-template-sheets';

// docs/specs/029-sheets/templates.md "The templates", "What one makes"
describe('sheetTemplateOfKind', () => {
  it('names a spreadsheet template’s sheet template, and none for any other', () => {
    expect(sheetTemplateOfKind('budget-planner')).toBe('budget');
    expect(sheetTemplateOfKind('contact-list')).toBe('contacts');
    for (const kind of ['blank-spreadsheet', 'threat-model', 'kanban', 42])
      expect(sheetTemplateOfKind(kind)).toBeUndefined();
  });
});

describe('spreadsheetTemplateSheet', () => {
  it('fills the sheet from its template, its chart a chart object', () => {
    const sheet = spreadsheetTemplateSheet('budget-planner', 'tab1', Date.now())!;
    expect(sheet).toMatchObject({ tabId: 'tab1', title: 'Budget' });
    expect(sheet.cells!.length).toBeGreaterThan(10);
    expect(sheet.layout!.objects?.filter((o) => o.kind === 'chart')).toHaveLength(1);
  });

  it('makes Blank Spreadsheet’s sheet blank, and nothing for another template', () => {
    expect(spreadsheetTemplateSheet('blank-spreadsheet', 'tab1', 0)).toMatchObject({
      title: 'Sheet1',
    });
    expect(spreadsheetTemplateSheet('blank-spreadsheet', 'tab1', 0)!.cells).toBeUndefined();
    expect(spreadsheetTemplateSheet('kanban', 'tab1', 0)).toBeNull();
  });
});
