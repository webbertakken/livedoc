// A spreadsheet's workbook changed through the api (docs/specs/029-sheets/sheet-store.md "Changing the workbook"):
// its sheets added, renamed and deleted with their tabs, and its settings saved. The request and response bodies; the
// shapes come from @livedoc/sheets.

import type {
  NamedFunction,
  WorkbookFormat,
  WorkbookRecord,
  WorkbookSettings,
} from '@livedoc/sheets';
import type { ConversionLoss } from '@livedoc/sheets/files';
import type { SheetCellDto, SheetDto, SheetLayout } from './sheets';

export type { WorkbookSettings } from '@livedoc/sheets';

// A sheet tab added: its name (by the sheet name's rules; `Sheet<n>` when absent), the tab it follows (last when
// absent), and its tab and sheet ids when the caller names them (an undo, a sync).
export type WorkbookSheetAddRequest = {
  name?: string;
  after?: string;
  tabId?: string;
  sheetId?: string;
  // Duplicate: the live sheet copied, layout and cells whole, after its tab unless `after` names one (sheet-store.md
  // "Changing the workbook").
  copyOf?: string;
  // Copy To from another spreadsheet: the sheet whole, its layout and the cells one request carries (the rest sent as
  // writes after), named from `name` by the sheet name's rules (sheet-store.md "Changing the workbook").
  seed?: WorkbookSheetSeed;
};

// A sheet carried in whole: its layout and its cells, as a new spreadsheet's seed sheets are.
export type WorkbookSheetSeed = { layout: SheetLayout; cells: SheetCellDto[] };

// The sheet tab as it landed: its place in the document's tabs, and its sheet whole.
export type WorkbookSheetTabDto = { id: string; name: string; orderIndex: number };

export type WorkbookSheetAddResponse = { tab: WorkbookSheetTabDto; sheet: SheetDto };

export type WorkbookSheetRenameRequest = { name: string };

// A sheet's tab moved after the tab named, or first for an empty name (spreadsheet.md "Sheets in the sheet bar").
export type WorkbookSheetMoveRequest = { after: string };

// The moved tab's place in the document's tabs.
export type WorkbookSheetMoveResponse = { tabId: string; sheetId: string; orderIndex: number };

// The sheet's title and its tab's name, as one, and the sheet's new rev.
export type WorkbookSheetRenameResponse = {
  tabId: string;
  sheetId: string;
  name: string;
  rev: number;
};

// The settings, whole: the dialog's Save Settings writes every one of them.
export type WorkbookSettingsRequest = { settings: WorkbookSettings };

export type WorkbookSettingsResponse = { workbook: WorkbookRecord; rev: number };

// PUT /documents/:id/workbook/functions: a spreadsheet's named functions saved whole (formulas.md "Named functions").
// Answered with the record as it now stands (WorkbookSettingsResponse).
export type WorkbookFunctionsRequest = { functions: NamedFunction[] };

// GET /documents/:id/workbook/conversion?to=<format>: what a file in `to` cannot hold that one in the workbook's own
// format could (files-and-print.md "Converting"), one entry a kind; none within one standard.
export type WorkbookConversionResponse = {
  from: WorkbookFormat;
  to: WorkbookFormat;
  losses: ConversionLoss[];
};

// POST /documents/:id/workbook/conversion: the workbook converted to `format`, of the other standard. Answered with
// the record as it now stands (WorkbookSettingsResponse).
export type WorkbookConvertRequest = { format: WorkbookFormat };

// POST /documents/:id/workbook/imports with a body: connect the spreadsheets its IMPORTRANGEs read (formulas.md
// "Connecting two spreadsheets"); without one, allow its web imports (imports.md "Allow access").
export type WorkbookConnectRequest = { sources: string[] };

// GET /documents/:id/workbook/link?sheet=<sheetId>&since=<version>: a sheet of the spreadsheet as another document
// reads it (docs/specs/029-sheets/plan-links.md "Reading a sheet from another document", D505): the spreadsheet's name,
// the workbook's visible sheets in tab order, its locale, its version, and the sheet named as its values (null when none is named or held);
// `unchanged` alone when the version asked with is the workbook's.
export type WorkbookLinkResponse =
  | { unchanged: true; version: string }
  | {
      version: string;
      name: string;
      locale: string;
      sheets: { id: string; title: string }[];
      sheet: SheetDto | null;
    };

// POST /documents/:id/workbook/link: a form connected to a sheet of the spreadsheet, so its responses land there
// (plan-links.md "Form responses", D506); by an Editor of both. DELETE with ?document=&tab= takes a form's connection
// back (an Editor of either), with ?sheet= every one to that sheet (Unlink Form, an Editor of the spreadsheet).
// Both answer the record as it now stands (WorkbookSettingsResponse).
export type WorkbookFormLinkRequest = { document: string; tab: string; sheet: string };

// What only the workbook's doors refuse; the rest are the sheet store's (SHEET_ERRORS).
export const WORKBOOK_ERRORS = [
  // The document is no spreadsheet.
  'workbook_not_found',
  // A settings body that is not the workbook's settings.
  'settings_invalid',
  // The settings name a cards' document the Editor may not open (plan-links.md "Who names the cards' document").
  'cards_document_refused',
  // A file or a conversion asked in a format that is none (files-and-print.md).
  'file_type_unknown',
  // A conversion to the standard the workbook is already in (files-and-print.md "Converting").
  'format_same_standard',
  // An import fetched for a spreadsheet an Editor has not allowed (imports.md "Allow access").
  'imports_not_allowed',
  // An import's query string that is no import.
  'import_invalid',
  // A picture IMAGE asked for that is not fetched, not a picture, or kept where Google refuses (imports.md "IMAGE").
  'image_refused',
  // A connect body whose sources are not document ids (formulas.md "Connecting two spreadsheets").
  'range_sources_invalid',
  // A connect past the sources a workbook keeps (WORKBOOK_RANGE_SOURCES_MAX).
  'range_sources_full',
  // A functions body that is not a list of well made named functions (formulas.md "Named functions").
  'functions_invalid',
  // More named functions than a workbook keeps (NAMED_FUNCTIONS_MAX).
  'functions_full',
  // A link read of a workbook past the cells a read works out (plan-links.md "Reading a sheet from another document").
  'link_too_large',
  // A CSV or TSV of a sheet whose formulas read more than a server works out (performance.md "On a server").
  'workbook_too_heavy',
  // A form link body or query that names no form or sheet (plan-links.md "Form responses").
  'form_link_invalid',
  // A connection past the forms a workbook keeps (WORKBOOK_FORMS_MAX).
  'forms_full',
] as const;
export type WorkbookError = (typeof WORKBOOK_ERRORS)[number];

// The room op for the settings saved (a system op: only the api sends it), with the workbook row's new rev.
export type WorkbookRoomOp = { kind: 'workbook'; workbook: WorkbookRecord; rev: number };
