import { describe, expect, it } from 'vitest';
import type { OfficeCatalogue, OfficeEntry } from './office-catalogue';
import { OFFICE_REPORT_ABUSE_ITEM, officeReportAbuseItem } from './office-help-pages';
import { PDF_MENUS } from '@/lib/pdf-document/pdf-menus';
import { spreadsheetMenus } from '@/lib/spreadsheet/spreadsheet-menus';
import { textDocumentMenus } from '@/lib/text-document/text-document-menus';

// docs/specs/016-platform/abuse-reports.md "Where": Help > Report abuse in every office kind's Help menu, the shell's
// one item, open to every share level; a spreadsheet's in its Title Case.

const helpOf = (catalogue: OfficeCatalogue): readonly OfficeEntry[] =>
  catalogue.find((menu) => menu.id === 'help')!.entries;

describe('Help > Report abuse', () => {
  it.each([
    ['a text document', textDocumentMenus('ooxml'), 'Report abuse'],
    ['a PDF', PDF_MENUS, 'Report abuse'],
    ['a spreadsheet', spreadsheetMenus('ods', 'en-GB'), 'Report Abuse'],
  ] as const)('is in %s’s Help menu, the shell’s own item', (_, catalogue, label) => {
    expect(helpOf(catalogue)).toContainEqual(officeReportAbuseItem(label));
  });

  it('is built and open to every share level', () => {
    expect(officeReportAbuseItem()).toMatchObject({
      id: OFFICE_REPORT_ABUSE_ITEM,
      label: 'Report abuse',
      level: 'view',
      status: 'built',
    });
  });
});
