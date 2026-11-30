// The sheet model (docs/specs/029-sheets/sheet-store.md "What a sheet is").
// Cells are keyed by row id and column id, never by position: a row's place is only its index in the layout.
import type { ErrorCode } from './formula/values';
import type { Protection } from './protection';
import type { SheetTable } from './tables/table';
import { makeAxisIds, type Rand } from './ids';
import { SHEET_COLS_NEW, SHEET_ROWS_NEW, SHEET_TITLE_MAX } from './limits';
import { CellMap } from './cells/cell-map';
import type { Rotation } from './text/rotation';
import type { SheetObject } from './objects/sheet-objects';
import type { SheetFilterView } from './filter-views';
import type { PrintSettings } from './print/print-settings';

// A reference in a stored formula, by ids. Absent corner ids mean a whole column (no
// rows) or a whole row (no columns).
export type StoredRef = {
  // Another sheet, by id; or by title when no sheet of that title existed when it was written.
  s?: string;
  st?: string;
  r1?: string;
  c1?: string;
  r2?: string;
  c2?: string;
  // Absolute bits: 1 the first row, 2 the first column, 4 the second row, 8 the second column.
  a?: number;
  // Open-ended: `A2:A` runs to the last row ('r'), `A2:2` to the last column ('c').
  open?: 'r' | 'c';
  // `B2#`: the whole spilled range of B2.
  spill?: true;
  // A reference to a sheet by title (`st`) keeps positions, as there was no layout to take ids from:
  // [r1, c1, r2, c2], -1 where a part is absent.
  p?: [number, number, number, number];
  // A table reference (formulas.md "Table references"): the table by id (on sheet `s`, else the formula's own), its
  // columns from `tc1` to `tc2` (absent: every column; `tc1` alone: one), and its parts (TableArea bits; absent:
  // the data rows).
  t?: string;
  tc1?: string;
  tc2?: string;
  ta?: number;
};

// The value a file last showed for a formula calling a left-out function (formulas.md "Left-out functions", D578).
export type CachedValue = { n: number } | { s: string } | { b: boolean } | { e: ErrorCode };

// A formula as stored: its text with each reference replaced by `@<index>` into `r`; `c`, its cached value, only on a
// formula calling a left-out function.
export type StoredFormula = { t: string; r: StoredRef[]; c?: CachedValue };

// A picture of the gallery held as the cell's value (inserted-objects.md "Images in a cell", D630): the gallery image's
// id and its alt text.
export type CellPicture = { id: string; alt?: string };

export type CellInput =
  { n: number } | { s: string } | { b: boolean } | { f: StoredFormula } | { img: CellPicture };

// A double is three pixels drawn as two lines (formatting.md "Borders").
export type BorderStyle = 'solid' | 'dashed' | 'dotted' | 'double';
export type Border = { w: 1 | 2 | 3; s: BorderStyle; c: string };

export type NumberFormatKind =
  | 'auto'
  | 'number'
  | 'percent'
  | 'currency'
  | 'accounting'
  // Negatives in brackets, `#,##0.00;(#,##0.00)` (formatting.md "Number formats").
  | 'financial'
  | 'scientific'
  | 'date'
  | 'time'
  | 'datetime'
  | 'duration'
  | 'text'
  // A format code (`nc`), as TEXT reads one (sheet.md "Formatting").
  | 'custom';

// A whole number of points, FONT_SIZE_MIN to FONT_SIZE_MAX (format.ts); FONT_SIZES are the steps − and + take.
export type FontSize = number;

export type CellFormat = {
  nf?: NumberFormatKind;
  dp?: number;
  cur?: string;
  b?: true;
  i?: true;
  u?: true;
  st?: true;
  fc?: string;
  bg?: string;
  // An editor font's id (a Plan Sheet's, docs/specs/004-interface-design/fonts.md) or a family by name (a spreadsheet's,
  // formatting.md "Font"); unset, the tab's font.
  ff?: string;
  fs?: FontSize;
  ha?: 'l' | 'c' | 'r';
  va?: 't' | 'm' | 'b';
  wr?: 'o' | 'w' | 'c';
  // Rotation (formatting.md "Alignment, wrapping, rotation"): a whole angle, counterclockwise, or stacked.
  ro?: Rotation;
  bt?: Border;
  br?: Border;
  bb?: Border;
  bl?: Border;
  // The Custom number format's code (with nf 'custom').
  nc?: string;
  // The cell's link, the whole cell's (inserted-objects.md "A cell's link", D636): an address, or a sheet or range of
  // this workbook (`#gid=<sheet id>&range=<A1>`, cell-link.ts).
  ln?: string;
};

// A cell: its input, its format and its note (review.md "Notes"), each absent when it has none.
export type Cell = { input?: CellInput; format?: CellFormat; note?: string };

// A rectangle by ids (merges, the filter's range, presence).
export type IdRange = { r1: string; c1: string; r2: string; c2: string };

export type ConditionOp =
  | 'empty'
  | 'notEmpty'
  | 'contains'
  | 'notContains'
  | 'startsWith'
  | 'endsWith'
  | 'exactly'
  | 'dateBefore'
  | 'dateAfter'
  | 'dateOn'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'between'
  | 'notBetween'
  | 'eq'
  | 'neq';

// A column's filter: the displayed values kept (Filter by Values), a condition (Filter by Condition) and/or the fill
// or text colour its cells are drawn in (Filter by Colour); a row is kept only when it meets every one set.
export type FilterColour = { key: 'bg' | 'fc'; is: string };
// A date condition's day or days counted from today (data-tools.md "Filters, filter views and slicers"), in place of
// an exact date.
export type DatePeriod = 'today' | 'tomorrow' | 'yesterday' | 'pastWeek' | 'pastMonth' | 'pastYear';
export type FilterCondition = {
  values?: string[];
  // Custom Formula Is (`formula`): `fx`, written for the filter's first row under its header, true to keep a row.
  op?: ConditionOp | 'formula';
  a?: string;
  b?: string;
  // Date Is, Date Is Before, Date Is After: a period from today rather than the exact date in `a`.
  d?: DatePeriod;
  fx?: StoredFormula;
  colour?: FilterColour;
};

export type SheetFilter = IdRange & { conds: Record<string, FilterCondition> };

// Validation rules (docs/specs/029-sheets/data-validation.md): what a range of
// cells may hold.
export type DropdownOption = { v: string; c?: string };
// A Dropdown from a Range's cells: on the rule's own sheet, or on another by id (`s`), or by title (`st`) once
// copied to a spreadsheet that may not hold it.
export type RuleSource = IdRange & { s?: string; st?: string };
export type ValidationKind = 'list' | 'range' | 'check' | 'num' | 'date' | 'text' | 'formula';
export type NumOp = 'between' | 'notBetween' | 'gt' | 'gte' | 'lt' | 'lte' | 'eq' | 'neq';
export type DateOp =
  'valid' | 'before' | 'onOrBefore' | 'after' | 'onOrAfter' | 'on' | 'between' | 'notBetween';
export type TextOp = 'contains' | 'notContains' | 'exactly' | 'email' | 'url';
export type ValidationRule = IdRange & {
  id: string;
  is: ValidationKind;
  // A Dropdown's options; a Dropdown from a Range's cells.
  opts?: DropdownOption[];
  src?: RuleSource;
  // Allow Multiple Selections (a dropdown's): its cells hold one or more options, joined by ", ".
  multi?: true;
  // A dropdown's Display: absent is Chip.
  show?: 'arrow' | 'plain';
  op?: NumOp | DateOp | TextOp;
  // Number and Date: numbers (a date's day number); Text: a string.
  a?: number | string;
  b?: number;
  // A Checkbox's custom cell values (Use Custom Cell Values): the ticked one and, only with it, the unticked one
  // (absent: unticked is the empty cell). Absent: TRUE and FALSE.
  on?: string | number;
  off?: string | number;
  // Custom Formula Is: written for the range's top-left cell, moved to each cell as a copied formula is.
  fx?: StoredFormula;
  // Show a Warning (absent: Reject the Value).
  warn?: true;
  help?: string;
};

// Format rules (docs/specs/029-sheets/conditional-formatting.md): a condition and its style, or a colour scale.
export type FormatStyle = Pick<CellFormat, 'b' | 'i' | 'u' | 'st' | 'fc' | 'bg'>;
export type ScalePoint = { c: string; at: 'min' | 'max' | 'num' | 'pct' | 'pctile'; v?: number };
export type FormatRule = IdRange & {
  id: string;
  // The rectangles after the anchor (the rule's own corners), when its range is several.
  also?: IdRange[];
  is: 'when' | 'scale';
  op?: ConditionOp | 'formula';
  a?: string;
  b?: string;
  // Custom Formula Is: written for the range's top-left cell.
  fx?: StoredFormula;
  style?: FormatStyle;
  min?: ScalePoint;
  mid?: ScalePoint;
  max?: ScalePoint;
};

// Alternating colours (docs/specs/029-sheets/formatting.md "Alternating colours"): a range's rows shaded, the header
// and footer rows when switched on, the rest colour 1 and colour 2 alternating; each colour lower-case #rrggbb.
export type BandingColours = { head: string; band1: string; band2: string; foot: string };
export type Banding = IdRange & BandingColours & { id: string; header?: true; footer?: true };

// A collapsed group: the group of depth `depth` holding the line `at`.
export type GroupMark = { at: string; depth: number };

export type SheetLayout = {
  rows: string[];
  cols: string[];
  rowSize?: Record<string, number>;
  colSize?: Record<string, number>;
  hiddenRows?: string[];
  hiddenCols?: string[];
  // Groups (docs/specs/029-sheets/grid-and-editing.md "Groups and the outline"): each grouped line's depth (1 to
  // OUTLINE_DEPTH_MAX), the collapsed groups by a line in them and their depth, and the side the controls sit on.
  rowDepth?: Record<string, number>;
  colDepth?: Record<string, number>;
  rowCollapsed?: GroupMark[];
  colCollapsed?: GroupMark[];
  controlsAfter?: { r?: true; c?: true };
  frozenRows?: number;
  frozenCols?: number;
  merges?: IdRange[];
  filter?: SheetFilter;
  // Filter views (docs/specs/029-sheets/data-tools.md "Filters, filter views and slicers"), each by id.
  filterViews?: SheetFilterView[];
  // The sheet's own look, from the Sheet's settings (docs/specs/029-sheets/sheet.md "Sheet Settings"); absent is the
  // default: gridlines and headers shown, lines COLUMN_WIDTH_NEW wide and ROW_HEIGHT_NEW tall unless sized.
  showGrid?: false;
  showHeaders?: false;
  colWidth?: number;
  rowHeight?: number;
  // A sheet placed from the palette, not set up yet (sheet.md "Setup Sheet"): the Setup Sheet card shows while it
  // has no cells.
  setupPending?: true;
  // A spreadsheet's sheet tab: its colour (lower-case #rrggbb) and whether it is hidden from the sheet bar
  // (docs/specs/029-sheets/spreadsheet.md "Sheets in the sheet bar", D177).
  tabColour?: string;
  hidden?: true;
  // Card tables a sheet held before they went (sheet.md "Card tables"): stored only, read by the migration, which
  // drops them; no write sets or changes one.
  cardTables?: CardTable[];
  // Named ranges (docs/specs/029-sheets/sheet.md "Named ranges"): each a name and the cells it covers, by id.
  names?: RangeName[];
  // Protected ranges and the protected sheet (data-tools.md "Protected ranges"), each by id.
  protections?: Protection[];
  // Tables (data-tools.md "Tables"), none overlapping another.
  tables?: SheetTable[];
  // Validation rules and format rules (data-validation.md, conditional-formatting.md); format rules in list order.
  rules?: ValidationRule[];
  formatRules?: FormatRule[];
  // Alternating colours, none overlapping another.
  bands?: Banding[];
  // What floats over the cells, in paint order (charts.md "The model").
  objects?: SheetObject[];
  // The print settings the sheet keeps (docs/specs/029-sheets/files-and-print.md "Print"): only what differs from
  // the defaults (D596).
  print?: PrintSettings;
};

// A named range: its name as given (looked up case aside) and its cells, as a merge's, by row and column ids.
export type RangeName = { name: string } & IdRange;

// A stored card table: its header row, each column's card field (as the header named it), which row was which card
// (row id to item id), and the card type new rows took.
export type CardTable = {
  id: string;
  head: string;
  cols: { c: string; field: string }[];
  rows: Record<string, string>;
  type: string;
  // Rows edited and not yet saved to their cards.
  drafts?: string[];
  // The column, just past the table's, that held a draft row's Save and Cancel.
  controls?: string;
};

export type SheetPerson = { id: string; name: string; color: string };

export type Sheet = {
  id: string;
  tabId: string;
  title: string;
  layout: SheetLayout;
  // The compact store (./cells/cell-map): a Map of cell key to cell.
  cells: CellMap;
  rev: number;
  createdAt: number;
  updatedAt: number;
  updatedBy: SheetPerson;
};

export function cellKey(rowId: string, colId: string): string {
  return `${rowId}:${colId}`;
}

export function splitCellKey(key: string): { r: string; c: string } {
  const i = key.indexOf(':');
  return { r: key.slice(0, i), c: key.slice(i + 1) };
}

export function emptyLayout(
  rand: Rand = Math.random,
  rows = SHEET_ROWS_NEW,
  cols = SHEET_COLS_NEW,
): SheetLayout {
  const ids = makeAxisIds(rows + cols, rand);
  return { rows: ids.slice(0, rows), cols: ids.slice(rows) };
}

export const NOBODY: SheetPerson = { id: '', name: 'Someone', color: '#94a3b8' };

export function emptySheet(init: {
  id: string;
  tabId: string;
  title: string;
  layout?: SheetLayout;
  now?: number;
  by?: SheetPerson;
  rand?: Rand;
}): Sheet {
  const now = init.now ?? 0;
  return {
    id: init.id,
    tabId: init.tabId,
    title: init.title,
    layout: init.layout ?? emptyLayout(init.rand),
    cells: new CellMap(),
    rev: 0,
    createdAt: now,
    updatedAt: now,
    updatedBy: init.by ?? NOBODY,
  };
}

// The next free "Sheet N" title among `taken` (case ignored), as a placed sheet is named.
export function nextSheetTitle(taken: readonly string[], base = 'Sheet'): string {
  const lower = new Set(taken.map((t) => t.toLowerCase()));
  for (let n = 1; ; n++) {
    const title = `${base} ${n}`;
    if (!lower.has(title.toLowerCase())) return title;
  }
}

// A title asked for (a dropped file's name), kept unique among `taken`: as it is, else "<title> 2", "<title> 3", ...
// Trimmed to the title limit; an empty one becomes the next "Sheet n".
export function uniqueSheetTitle(wanted: string, taken: readonly string[]): string {
  const base = wanted
    .trim()
    .slice(0, SHEET_TITLE_MAX - 4)
    .trim();
  if (!base) return nextSheetTitle(taken);
  const lower = new Set(taken.map((t) => t.toLowerCase()));
  if (!lower.has(base.toLowerCase())) return base;
  for (let n = 2; ; n++) {
    const title = `${base} ${n}`;
    if (!lower.has(title.toLowerCase())) return title;
  }
}

// A copy's title: "<title> (copy)", then "(copy 2)", ... kept unique among `taken`.
export function copyTitle(title: string, taken: readonly string[]): string {
  const lower = new Set(taken.map((t) => t.toLowerCase()));
  const first = `${title} (copy)`;
  if (!lower.has(first.toLowerCase())) return first;
  for (let n = 2; ; n++) {
    const t = `${title} (copy ${n})`;
    if (!lower.has(t.toLowerCase())) return t;
  }
}
