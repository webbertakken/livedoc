// A spreadsheet template's new document (docs/specs/029-sheets/templates.md "What one makes").
import { describe, expect, it } from 'vitest';
import { spreadsheetTemplateContent } from './spreadsheet-template-content';

describe('spreadsheetTemplateContent', () => {
  it('makes one sheet tab named as its sheet template, filled from it, with its chart', () => {
    const content = spreadsheetTemplateContent('tab1', 'budget-planner')!;
    expect(content.tabs).toBeNull();
    expect(content.tab).toEqual({ id: 'tab1', name: 'Budget', kind: 'sheet', elements: [] });
    expect([content.itemTypes, content.seedItems]).toEqual([null, []]);
    const [sheet, ...others] = content.sheets!;
    expect(others).toEqual([]);
    expect(sheet).toMatchObject({ tabId: 'tab1', title: 'Budget' });
    expect(sheet!.cells!.length).toBeGreaterThan(10);
    expect(sheet!.layout!.objects?.filter((o) => o.kind === 'chart')).toHaveLength(1);
    expect(content.workbook).toBeDefined();
  });

  it('makes a template with no chart without one', () => {
    const sheet = spreadsheetTemplateContent('tab1', 'contact-list')!.sheets![0]!;
    expect(sheet.title).toBe('Contacts');
    expect(sheet.layout!.objects?.some((o) => o.kind === 'chart') ?? false).toBe(false);
  });

  it('answers null for a template that is not a spreadsheet', () => {
    expect(spreadsheetTemplateContent('tab1', 'kanban')).toBeNull();
    expect(spreadsheetTemplateContent('tab1', 'blank-spreadsheet')).toBeNull();
    // A companion sheet's Diagram template makes its drawing.
    expect(spreadsheetTemplateContent('tab1', 'threat-model')).toBeNull();
  });
});
