// What a document's Sheets migration writes (docs/specs/029-sheets/migration.md "The run", "In place", "Split"): from
// its plan and what its room read, the workbook, its sheet tabs in order (in place each Sheet tab kept, a new tab after
// it for each further sheet; split, every tab new in the spreadsheet made), the tabs that go, and each sheet's layout
// as a spreadsheet's sheet. Pure; the room carries it out in one transaction and checks what it wrote.
//
// - A sheet loses its card tables and a waiting setup; its empty, unread Controls columns go as Delete Column takes
//   them (D534).
// - A chart anchored in a sheet becomes the sheet's chart, at the cell its px fall in by the stored sizes (D533).
// - A sheet over the objects a sheet takes, or a chart that is not one, refuses the document by name (D535).
import { makeAxisIds, type Rand } from '../ids';
import { axisOffsets, baseRowHeight, colWidth, indexAtOffset, layoutIndex } from '../layout';
import {
  isSheetObject,
  OBJECT_OFFSET_MAX,
  SHEET_CHART_SIZE_MAX,
  SHEET_CHART_SIZE_MIN,
  SHEET_OBJECTS_MAX,
  type CellAnchor,
  type SheetChart,
} from '../objects/sheet-objects';
import type { SheetLayout } from '../sheet';
import { applyLayoutChange } from '../store-layout';
import { WorkbookRecord } from '../workbook-record';
import type { MigratedSheet, MovingSheetMigrationPlan } from './sheet-migration-plan';

/** A chart element as the room read it: its chart model (type, range, look, size) and its px in its Sheet. */
export type MigrationChart = {
  readonly chart: Omit<SheetChart, 'id' | 'kind' | 'at'>;
  readonly x: number;
  readonly y: number;
};

/** A planned sheet as the room read it: its layout (with its row and column order) and the columns in use. */
export type MigrationSheetBody = {
  readonly layout: SheetLayout;
  // Columns a cell lies in, or a formula of the workbook reads: a Controls column among them stays (D534).
  readonly colsHeld: ReadonlySet<string>;
};

export type MigrationSettings = { readonly locale: string; readonly timeZone: string };

// A workbook's settings when its owner's are unknown (migration.md "In place", D527).
export const MIGRATION_SETTINGS_DEFAULT: MigrationSettings = { locale: 'en-GB', timeZone: 'UTC' };

export type ConversionDeps = {
  // The document the plan is of: the workbook's Cards From names it.
  readonly documentId: string;
  // The owner's locale and time zone, or null when unknown.
  readonly settings: MigrationSettings | null;
  // Chart elements read, by element id.
  readonly charts: ReadonlyMap<string, MigrationChart>;
  // A new tab's id (the room's UUID).
  readonly newTabId: () => string;
  // A new chart's id is drawn from it.
  readonly rand: Rand;
};

export type ConvertedSheet = {
  readonly sheetId: string;
  readonly tabId: string;
  readonly title: string;
  readonly layout: SheetLayout;
  // Controls columns taken off its order.
  readonly colsDropped: readonly string[];
};

export type ConversionRefusal =
  | { readonly k: 'sheet_missing' | 'objects_over_cap'; readonly sheetId: string }
  | {
      readonly k: 'chart_missing' | 'chart_invalid';
      readonly sheetId: string;
      readonly elementId: string;
    };

export type SheetMigrationConversion =
  | {
      readonly ok: true;
      readonly record: WorkbookRecord;
      // The workbook's tabs, in order: a Sheet tab kept in place (`made` false), or a new one.
      readonly tabs: readonly {
        readonly id: string;
        readonly name: string;
        readonly made: boolean;
      }[];
      // The document's tabs that go.
      readonly tabsRemoved: readonly string[];
      readonly sheets: readonly ConvertedSheet[];
    }
  | { readonly ok: false; readonly refusal: ConversionRefusal };

type SheetConversion =
  | { readonly ok: true; readonly layout: SheetLayout; readonly colsDropped: string[] }
  | { readonly ok: false; readonly refusal: ConversionRefusal };

// The line a px falls in by prefix sums of sizes, and the px into it; a hidden line (no size) steps back to the one
// drawn there, and a px past the end stays in the last line.
function lineAt(offsets: Float64Array, px: number): { at: number; into: number } {
  let at = indexAtOffset(offsets, px);
  while (at > 0 && offsets[at + 1]! - offsets[at]! <= 0) at--;
  return { at, into: px - offsets[at]! };
}

/** The cell a px from A1's corner falls in by the layout's stored sizes, and the px into it (D533). */
export function anchorOfPx(layout: SheetLayout, x: number, y: number): CellAnchor {
  const ix = layoutIndex(layout);
  const rows = axisOffsets(layout.rows, (id) => baseRowHeight(layout, id), ix.hiddenRows);
  const cols = axisOffsets(layout.cols, (id) => colWidth(layout, id), ix.hiddenCols);
  const r = lineAt(rows, Math.max(0, y));
  const c = lineAt(cols, Math.max(0, x));
  const offset = (v: number) => Math.round(Math.min(OBJECT_OFFSET_MAX, Math.max(0, v)));
  return { r: layout.rows[r.at]!, c: layout.cols[c.at]!, dx: offset(c.into), dy: offset(r.into) };
}

const sized = (v: number, min: number) =>
  Math.round(Math.min(SHEET_CHART_SIZE_MAX, Math.max(min, v)));

function convertSheet(
  sheet: MigratedSheet,
  body: MigrationSheetBody,
  deps: ConversionDeps,
): SheetConversion {
  const { cardTables: _cardTables, setupPending: _setupPending, ...kept } = body.layout;
  const objects = kept.objects ?? [];
  if (objects.length + sheet.charts.length > SHEET_OBJECTS_MAX)
    return { ok: false, refusal: { k: 'objects_over_cap', sheetId: sheet.sheetId } };
  const ids = makeAxisIds(sheet.charts.length, deps.rand, new Set(objects.map((x) => x.id)));
  const charts: SheetChart[] = [];
  for (const [i, elementId] of sheet.charts.entries()) {
    const read = deps.charts.get(elementId);
    if (!read)
      return { ok: false, refusal: { k: 'chart_missing', sheetId: sheet.sheetId, elementId } };
    const id = ids[i]!;
    const chart: SheetChart = {
      ...read.chart,
      id,
      kind: 'chart',
      at: anchorOfPx(kept, read.x, read.y),
      width: sized(read.chart.width, SHEET_CHART_SIZE_MIN.width),
      height: sized(read.chart.height, SHEET_CHART_SIZE_MIN.height),
    };
    if (!isSheetObject(chart, id))
      return { ok: false, refusal: { k: 'chart_invalid', sheetId: sheet.sheetId, elementId } };
    charts.push(chart);
  }
  let layout: SheetLayout = charts.length ? { ...kept, objects: [...objects, ...charts] } : kept;
  // Only a Controls column still on the sheet, empty and unread, and never the sheet's last column (D513, D534).
  const colsDropped = sheet.controlCols.filter(
    (c, i, all) => all.indexOf(c) === i && layout.cols.includes(c) && !body.colsHeld.has(c),
  );
  while (colsDropped.length >= layout.cols.length) colsDropped.pop();
  if (colsDropped.length) layout = applyLayoutChange(layout, { k: 'deleteCols', ids: colsDropped });
  return { ok: true, layout, colsDropped };
}

/** The writes a plan makes of the document its room read (migration.md "In place", "Split"). */
export function convertSheetMigration(
  plan: MovingSheetMigrationPlan,
  bodies: ReadonlyMap<string, MigrationSheetBody>,
  deps: ConversionDeps,
): SheetMigrationConversion {
  const made = WorkbookRecord.create(deps.settings ?? MIGRATION_SETTINGS_DEFAULT);
  const record: WorkbookRecord = {
    ...made,
    settings: { ...made.settings, cardsDocument: deps.documentId },
  };
  const tabs: { id: string; name: string; made: boolean }[] = [];
  const sheets: ConvertedSheet[] = [];
  for (const sheet of plan.sheets) {
    const body = bodies.get(sheet.sheetId);
    if (!body) return { ok: false, refusal: { k: 'sheet_missing', sheetId: sheet.sheetId } };
    const converted = convertSheet(sheet, body, deps);
    if (!converted.ok) return converted;
    // The plan lists a Sheet tab's own sheet first and its further sheets after it, so each new tab follows its own;
    // split, no sheet keeps a tab.
    const tab = sheet.tabId
      ? { id: sheet.tabId, name: sheet.name, made: false }
      : { id: deps.newTabId(), name: sheet.name, made: true };
    tabs.push(tab);
    sheets.push({
      sheetId: sheet.sheetId,
      tabId: tab.id,
      title: sheet.name,
      layout: converted.layout,
      colsDropped: converted.colsDropped,
    });
  }
  return { ok: true, record, tabs, tabsRemoved: plan.tabsRemoved, sheets };
}
