// @vitest-environment jsdom
// What New Document makes of a template (docs/specs/007-editor/new-document-route.md; a spreadsheet template's,
// docs/specs/029-sheets/templates.md "What one makes").
import { describe, expect, it } from 'vitest';
import { newDocumentContent } from './new-document-content';
import { takePendingCompanionSpreadsheet } from './pending-companion-spreadsheet';

const make = (templateKind: Parameters<typeof newDocumentContent>[0]['templateKind']) =>
  newDocumentContent({ templateKind, themeId: 'default', tabId: 'tab1', via: 'test' });

describe('newDocumentContent', () => {
  it('makes a spreadsheet template a spreadsheet: one sheet tab, its sheet and a workbook', async () => {
    const content = await make('invoice');
    expect(content.tabs).toBeNull();
    expect(content.tab).toMatchObject({ id: 'tab1', name: 'Invoice', kind: 'sheet' });
    expect(content.sheets).toHaveLength(1);
    expect(content.workbook).toBeDefined();
    expect([content.itemTypes, content.seedItems]).toEqual([null, []]);
  });

  it('makes Blank Spreadsheet a blank spreadsheet', async () => {
    const content = await make('blank-spreadsheet');
    expect(content.tab).toMatchObject({ name: 'Sheet1', kind: 'sheet' });
    expect(content.sheets![0]!.cells).toBeUndefined();
    expect(content.workbook).toBeDefined();
  });

  // docs/specs/029-sheets/templates.md "A companion template in the editor and New Document" (D524).
  it('makes a companion template its drawing alone, its spreadsheet left for the editor', async () => {
    const content = await make('threat-model');
    expect(content.tabs?.map((t) => t.name)).toEqual(['Threat Model']);
    expect(content.sheets).toBeUndefined();
    expect(takePendingCompanionSpreadsheet('tab1')).toBe('threat-model');
    await make('swot');
    expect(takePendingCompanionSpreadsheet('tab1')).toBeNull();
  });

  it('makes a board template its Plan tabs, with no workbook', async () => {
    const content = await make('kanban');
    expect(content.tabs?.length).toBeGreaterThan(0);
    expect(content.workbook).toBeUndefined();
  });
});
