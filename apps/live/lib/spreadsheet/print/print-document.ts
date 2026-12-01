// What one print holds (docs/specs/029-sheets/files-and-print.md "Print", D595): the open sheet, every sheet not
// hidden, or the selected cells, each laid out in the print settings, its pages numbered across the whole print and
// drawn only when asked for, so the view's preview draws the pages it shows and the PDF every one; with Show Notes,
// each sheet's notes on pages of their own after its cells (D599). Refused past SHEET_PRINT_PAGES_MAX pages. Pure.
import {
  SHEET_PRINT_PAGES_MAX,
  sheetPrintLayout,
  type PrintArea,
  type PrintBreaks,
  type PrintPage,
  type ResolvedPrint,
  type Workbook,
} from '@livedoc/sheets';
import type { LaidOutFace } from '@livedoc/pdf-documents/laid-out';
import { notePageItems, notePages, type NoteLine } from './print-notes';
import { printPageItems, type DrawnPage, type PrintMeasure } from './print-page-items';

// A page of a print: a sheet's cells at a scale, or a page of its notes.
type Printed =
  | { readonly page: PrintPage; readonly scale: number }
  | { readonly sheetId: string; readonly notes: readonly NoteLine[] };

/** What the view's Print choice covers. */
export type PrintWhat = 'sheet' | 'workbook' | 'selection';

/** A print's pages: how many, each drawn on asking; or too many to make, counted. */
export type PrintDocument =
  | {
      readonly ok: true;
      readonly count: number;
      readonly page: (index: number) => DrawnPage;
    }
  | { readonly ok: false; readonly count: number };

export function printDocument(input: {
  readonly wb: Workbook;
  readonly what: PrintWhat;
  /** The sheets it covers, in order: the open one, or every sheet not hidden. */
  readonly sheetIds: readonly string[];
  /** The selection on the open sheet, for Selected Cells. */
  readonly selection: PrintArea | null;
  readonly resolved: ResolvedPrint;
  /** One sheet's custom page breaks as drafted, in place of its own (D598). */
  readonly breaks?: { readonly sheetId: string; readonly breaks: PrintBreaks };
  readonly font: string;
  /** The spreadsheet's name, the date and the time the header and footer read. */
  readonly title: string;
  readonly date: string;
  readonly time: string;
  readonly measure: PrintMeasure;
}): PrintDocument {
  const { wb, what, resolved, font } = input;
  const pages: Printed[] = [];
  let count = 0;
  for (const sheetId of input.sheetIds) {
    const area = what === 'selection' && input.selection ? input.selection : undefined;
    const drafted = input.breaks?.sheetId === sheetId ? input.breaks.breaks : undefined;
    const laid = sheetPrintLayout(wb, sheetId, resolved, {
      ...(area ? { area } : {}),
      ...(drafted ? { breaks: drafted } : {}),
      font,
      budget: Math.max(0, SHEET_PRINT_PAGES_MAX - count),
    });
    if (!laid) continue;
    count += laid.pageCount;
    if (count > SHEET_PRINT_PAGES_MAX) return { ok: false, count };
    for (const page of laid.pages) pages.push({ page, scale: laid.scale });
    const notes = notePages(laid.notes, resolved, font, input.measure);
    count += notes.length;
    if (count > SHEET_PRINT_PAGES_MAX) return { ok: false, count };
    for (const lines of notes) pages.push({ sheetId, notes: lines });
  }
  return {
    ok: true,
    count: pages.length,
    page: (index) => {
      const printed = pages[index]!;
      const sheetId = 'page' in printed ? printed.page.sheetId : printed.sheetId;
      const common = {
        resolved,
        font,
        number: index + 1,
        count: pages.length,
        fields: {
          title: input.title,
          sheet: wb.sheet(sheetId)?.title ?? '',
          date: input.date,
          time: input.time,
        },
        measure: input.measure,
      };
      return 'page' in printed
        ? printPageItems({ ...common, wb, page: printed.page, scale: printed.scale })
        : notePageItems({ ...common, lines: printed.notes });
    },
  };
}

/** Every face the pages name, once each by id. */
export function facesOf(pages: readonly DrawnPage[]): LaidOutFace[] {
  const out = new Map<string, LaidOutFace>();
  for (const drawn of pages) for (const face of drawn.faces) out.set(face.id, face);
  return [...out.values()];
}
