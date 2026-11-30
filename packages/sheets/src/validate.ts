// Validation of writes and new sheets: the api runs it on every write
// before storing, against the sheet as stored; the editor runs it before sending, so a refusal is said at once.
import { isCellPicture } from './images/cell-picture';
import { isProtection, PROTECTIONS_MAX } from './protection';
import { isColour, validFormatPatch, validFormat } from './format';
import { isAxisId, isSheetId } from './ids';
import { OUTLINE_DEPTH_MAX } from './limits';
import { storedAst } from './formula/stored';
import { leftOutCalls, readCachedValue } from './formula/left-out-functions';
import { isStoredRef } from './formula/stored-ref-shape';
import { tokenize } from './formula/tokens';
import {
  FORMULA_MAX,
  SHEET_COLS_MAX,
  SHEET_FREEZE_COLS_MAX,
  SHEET_FREEZE_ROWS_MAX,
  SHEET_MERGES_MAX,
  SHEET_TITLE_MAX,
  SHEET_WRITE_BYTES_MAX,
  SHEET_WRITE_CELLS_MAX,
  AXIS_SIZE_MAX,
  CARD_TABLES_MAX,
  RANGE_NAMES_MAX,
  CARD_TABLE_ROWS_MAX,
  COLUMN_WIDTH_MIN,
  ROW_HEIGHT_MIN,
  BANDINGS_MAX,
  FORMAT_RULES_MAX,
  VALIDATION_RULES_MAX,
} from './limits';
import { isFormatRule, isValidationRule } from './rules/rule-shape';
import { bandingOverlaps, isBanding } from './rules/bandings';
import { isSheetObject, SHEET_OBJECTS_MAX } from './objects/sheet-objects';
import { sheetSlicers, SLICERS_MAX } from './objects/sheet-slicer';
import {
  inputAllowed,
  ruleMessage,
  validationRuleAt,
  type FormulaAllows,
  type RuleCtx,
  type RangeValues,
} from './rules/validation';
import { layoutIndex } from './layout';
import { posRangeOf } from './layout';
import { applySheetWrite, type CellChange, type SheetWrite } from './store';
import { isCellNote, SHEET_NOTE_MAX } from './note';
import { applyLayoutChange, type LayoutChange } from './store-layout';
import { rangeNameProblem } from './range-names';
import { isSheetTable, tableOverlaps, TABLES_MAX, type SheetTable } from './tables/table';
import { isFilterCondition } from './filter';
import { storedFilterClashes } from './tables/table-filter';
import { FILTER_VIEWS_MAX, isSheetFilterView } from './filter-views';
import { SheetLimits } from './sheet-limits';
import { isPrintSettings } from './print/print-settings';
import { WORKBOOK_COLS_MAX } from './workbook/workbook-limits';
import {
  NOBODY,
  type Cell,
  type CellInput,
  type IdRange,
  type Sheet,
  type SheetLayout,
} from './sheet';

export type SheetRejection =
  | 'sheet_too_large'
  | 'sheet_full'
  | 'input_too_long'
  | 'formula_invalid'
  | 'format_invalid'
  // A note too long, or not plain text (review.md "Notes").
  | 'note_too_long'
  | 'note_invalid'
  | 'axis_id_invalid'
  | 'title_invalid'
  | 'merge_invalid'
  | 'filter_invalid'
  | 'write_too_large'
  | 'write_invalid'
  // A value a Reject validation rule refuses (data-validation.md), and a sheet past its rules' limit.
  | 'value_invalid'
  | 'rules_full'
  // A sheet past its objects' limit (charts.md "The model").
  | 'objects_full'
  // A write a protection does not admit (data-tools.md "Protected ranges").
  | 'protected'
  // A value or formula typed into a pivot table's anchor or output (pivot-tables.md "Working with one", D612).
  | 'pivot_cell'
  // The sheet's filter over part of a table, or a table over part of the filter (data-tools.md, D481).
  | 'filter_overlaps_table';

export type Validation =
  { ok: true } | { ok: false; error: SheetRejection; at?: string; line?: string };

const no = (error: SheetRejection, at?: string): Validation => ({
  ok: false,
  error,
  ...(at ? { at } : {}),
});
const OK: Validation = { ok: true };

// The sheet's filter set over a table it did not already overlap (D481); one stored before the rule stays (D480).
function newClash(layout: SheetLayout, filter: IdRange): boolean {
  const was = new Set(storedFilterClashes(layout, layout.filter).map((t) => t.id));
  return storedFilterClashes(layout, filter).some((t) => !was.has(t.id));
}

// A table set over any of the sheet's filter's cells, unless it already was (D480, D481).
function tableClash(layout: SheetLayout, table: SheetTable): boolean {
  const f = layout.filter;
  if (!f) return false;
  const was = storedFilterClashes(layout, f).some((t) => t.id === table.id);
  const tables = [...(layout.tables ?? []).filter((t) => t.id !== table.id), table];
  const now = storedFilterClashes({ ...layout, tables }, f).some((t) => t.id === table.id);
  return now && !was;
}

export function validInput(v: unknown): v is CellInput {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  const keys = Object.keys(v);
  if (keys.length !== 1) return false;
  const o = v as Record<string, unknown>;
  if ('n' in o) return typeof o.n === 'number' && Number.isFinite(o.n);
  if ('s' in o) return typeof o.s === 'string';
  if ('b' in o) return typeof o.b === 'boolean';
  if ('img' in o) return isCellPicture(o.img);
  if ('f' in o) {
    const f = o.f as Record<string, unknown>;
    if (typeof f !== 'object' || f === null || typeof f.t !== 'string' || !Array.isArray(f.r))
      return false;
    if (Object.keys(f).some((k) => k !== 't' && k !== 'r' && k !== 'c')) return false;
    if ('c' in f && readCachedValue(f.c) === null) return false;
    return f.r.every(isStoredRef);
  }
  return false;
}

function inputProblem(input: CellInput, limits: SheetLimits): SheetRejection | null {
  if ('s' in input && input.s.length > limits.input) return 'input_too_long';
  if ('f' in input) {
    if (input.f.t.length > FORMULA_MAX) return 'input_too_long';
    // Every @n must name a reference and every reference be named; the template must read.
    const used = tokenize(input.f.t, 0, true)
      .filter((t) => t.k === 'stored')
      .map((t) => Number(t.v));
    if (used.some((i) => i >= input.f.r.length)) return 'formula_invalid';
    if (new Set(used).size !== input.f.r.length) return 'formula_invalid';
    const ast = storedAst(input.f);
    if (ast === null) return 'formula_invalid';
    // A cached value belongs to a left-out function's formula alone (formulas.md "Left-out functions", D578).
    const { c } = input.f;
    if (c && leftOutCalls(ast).length === 0) return 'formula_invalid';
    if (c && 's' in c && c.s.length > limits.input) return 'input_too_long';
  }
  return null;
}

// The stored size of a cell, as the api counts it against SHEET_BYTES_MAX.
export function cellBytes(cell: Cell): number {
  return (
    (cell.input ? JSON.stringify(cell.input).length : 0) +
    (cell.format ? JSON.stringify(cell.format).length : 0) +
    (cell.note?.length ?? 0)
  );
}

export function sheetBytes(sheet: Sheet): number {
  let n = 0;
  for (const c of sheet.cells.values()) n += cellBytes(c);
  return n;
}

function cellChangeProblem(ch: CellChange, limits: SheetLimits): Validation {
  if (!isAxisId(ch.r) || !isAxisId(ch.c)) return no('axis_id_invalid', `${ch.r}:${ch.c}`);
  if (ch.i !== undefined && ch.i !== null) {
    if (!validInput(ch.i)) return no('write_invalid', `${ch.r}:${ch.c}`);
    const p = inputProblem(ch.i, limits);
    if (p) return no(p, `${ch.r}:${ch.c}`);
  }
  if (ch.f !== undefined && ch.f !== null && !validFormatPatch(ch.f))
    return no('format_invalid', `${ch.r}:${ch.c}`);
  if (ch.n !== undefined && ch.n !== null) {
    const p = noteProblem(ch.n);
    if (p) return no(p, `${ch.r}:${ch.c}`);
  }
  return OK;
}

// Why a note is refused: too long, or not a note at all; null when it is one.
function noteProblem(n: unknown): 'note_too_long' | 'note_invalid' | null {
  if (isCellNote(n)) return null;
  return typeof n === 'string' &&
    n.length > SHEET_NOTE_MAX &&
    isCellNote(n.slice(0, SHEET_NOTE_MAX))
    ? 'note_too_long'
    : 'note_invalid';
}

export function idRangeOk(range: unknown): range is IdRange {
  if (typeof range !== 'object' || range === null) return false;
  const r = range as Record<string, unknown>;
  return isAxisId(r.r1) && isAxisId(r.c1) && isAxisId(r.r2) && isAxisId(r.c2);
}

const shortText = (v: unknown, max: number) =>
  typeof v === 'string' && v.length > 0 && v.length <= max;

// A card table as a stored layout may still hold one (sheet.md "Card tables"): read only by the migration, carried
// by a copy or a restore of a sheet made before them; no write sets one.
function isCardTable(t: unknown, id: string): boolean {
  if (typeof t !== 'object' || t === null) return false;
  const x = t as Record<string, unknown>;
  if (x.id !== id || !isAxisId(x.head) || !shortText(x.type, 64)) return false;
  if (!Array.isArray(x.cols) || x.cols.length === 0 || x.cols.length > SHEET_COLS_MAX) return false;
  if (
    !x.cols.every(
      (col) =>
        typeof col === 'object' &&
        col !== null &&
        isAxisId((col as { c?: unknown }).c) &&
        shortText((col as { field?: unknown }).field, 60),
    )
  )
    return false;
  if (typeof x.rows !== 'object' || x.rows === null || Array.isArray(x.rows)) return false;
  const rows = Object.entries(x.rows as Record<string, unknown>);
  const drafts = x.drafts;
  if (
    drafts !== undefined &&
    (!Array.isArray(drafts) || drafts.length > CARD_TABLE_ROWS_MAX || !drafts.every(isAxisId))
  )
    return false;
  return (
    rows.length <= CARD_TABLE_ROWS_MAX &&
    rows.every(([r, item]) => isAxisId(r) && shortText(item, 64)) &&
    (x.controls === undefined || isAxisId(x.controls)) &&
    Object.keys(x).length ===
      5 + (drafts === undefined ? 0 : 1) + (x.controls === undefined ? 0 : 1)
  );
}

function layoutChangeProblem(ch: LayoutChange, layout: SheetLayout): Validation {
  switch (ch.k) {
    case 'insertRows':
    case 'insertCols': {
      const list = ch.k === 'insertRows' ? layout.rows : layout.cols;
      if (!Array.isArray(ch.ids) || ch.ids.length === 0 || !ch.ids.every(isAxisId))
        return no('axis_id_invalid');
      const taken = new Set(list);
      if (new Set(ch.ids).size !== ch.ids.length || ch.ids.some((id) => taken.has(id)))
        return no('axis_id_invalid');
      if (ch.after !== null && !isAxisId(ch.after)) return no('axis_id_invalid');
      return OK;
    }
    case 'deleteRows':
    case 'deleteCols':
    case 'moveRows':
    case 'moveCols':
    case 'orderRows':
    case 'orderCols':
      if (!Array.isArray(ch.ids) || !ch.ids.every(isAxisId)) return no('axis_id_invalid');
      if ('after' in ch && ch.after !== null && !isAxisId(ch.after)) return no('axis_id_invalid');
      return OK;
    case 'size': {
      if (!Array.isArray(ch.ids) || !ch.ids.every(isAxisId)) return no('axis_id_invalid');
      const min = ch.axis === 'r' ? ROW_HEIGHT_MIN : COLUMN_WIDTH_MIN;
      if (ch.px !== null && (!Number.isFinite(ch.px) || ch.px < min || ch.px > AXIS_SIZE_MAX))
        return no('write_invalid');
      return OK;
    }
    case 'hide':
      return Array.isArray(ch.ids) && ch.ids.every(isAxisId) && typeof ch.hidden === 'boolean'
        ? OK
        : no('write_invalid');
    case 'name': {
      if (typeof ch.name !== 'string') return no('write_invalid');
      if (ch.range === null) return OK;
      // Its cells must be on the sheet, and the name one it may take (renaming to another spelling of itself aside).
      const r = ch.range as Partial<IdRange> | undefined;
      const onSheet =
        !!r &&
        layout.rows.includes(r.r1!) &&
        layout.rows.includes(r.r2!) &&
        layout.cols.includes(r.c1!) &&
        layout.cols.includes(r.c2!);
      return onSheet && rangeNameProblem(ch.name, layout, { except: ch.name }) === null
        ? OK
        : no('write_invalid');
    }
    case 'options': {
      const flag = (v: unknown) => v === undefined || typeof v === 'boolean';
      const size = (v: unknown, min: number) =>
        v === undefined ||
        v === null ||
        (typeof v === 'number' && Number.isInteger(v) && v >= min && v <= AXIS_SIZE_MAX);
      const colour = (v: unknown) => v === undefined || v === null || isColour(v);
      return flag(ch.showGrid) &&
        flag(ch.showHeaders) &&
        flag(ch.setupPending) &&
        flag(ch.hidden) &&
        colour(ch.tabColour) &&
        size(ch.colWidth, COLUMN_WIDTH_MIN) &&
        size(ch.rowHeight, ROW_HEIGHT_MIN)
        ? OK
        : no('write_invalid');
    }
    case 'freeze': {
      const okCount = (n: number | undefined, max: number) =>
        n === undefined || (Number.isInteger(n) && n >= 0 && n <= max);
      return okCount(ch.rows, Math.min(layout.rows.length, SHEET_FREEZE_ROWS_MAX)) &&
        okCount(ch.cols, Math.min(layout.cols.length, SHEET_FREEZE_COLS_MAX))
        ? OK
        : no('write_invalid');
    }
    case 'merge':
    case 'unmerge':
      return idRangeOk(ch.range) ? OK : no('merge_invalid');
    case 'merges':
      return Array.isArray(ch.merges) && ch.merges.every(idRangeOk) ? OK : no('merge_invalid');
    case 'filter': {
      if (ch.filter === null) return OK;
      const conds: unknown = ch.filter.conds;
      return idRangeOk(ch.filter) &&
        typeof conds === 'object' &&
        conds !== null &&
        !Array.isArray(conds) &&
        // A condition a column, on a spreadsheet's widest sheet at most.
        Object.keys(conds).length <= WORKBOOK_COLS_MAX &&
        Object.entries(conds).every(
          ([col, cond]) => isAxisId(col) && isFilterCondition(cond, refsOk),
        )
        ? newClash(layout, ch.filter)
          ? no('filter_overlaps_table')
          : OK
        : no('filter_invalid');
    }
    case 'filterCond':
      return isAxisId(ch.col) && (ch.cond === null || isFilterCondition(ch.cond, refsOk))
        ? OK
        : no('filter_invalid');
    case 'tfilterCond': {
      // A column of a table whose filter is on (data-tools.md "A table's filter").
      const table = layout.tables?.find((t) => t.id === ch.id);
      const p = table?.filter && posRangeOf(layout, table);
      const c = layoutIndex(layout).colPos.get(ch.col);
      return p &&
        c !== undefined &&
        c >= p.c1 &&
        c <= p.c2 &&
        (ch.cond === null || isFilterCondition(ch.cond, refsOk))
        ? OK
        : no('filter_invalid');
    }
    case 'vrule':
      return typeof ch.id === 'string' &&
        isAxisId(ch.id) &&
        (ch.rule === null || isValidationRule(ch.rule, ch.id, layout, refsOk))
        ? OK
        : no('write_invalid');
    case 'frule':
      return typeof ch.id === 'string' &&
        isAxisId(ch.id) &&
        (ch.at === undefined || (Number.isInteger(ch.at) && ch.at >= 0)) &&
        (ch.rule === null || isFormatRule(ch.rule, ch.id, layout, refsOk))
        ? OK
        : no('write_invalid');
    case 'protection': {
      if (typeof ch.id !== 'string' || !isAxisId(ch.id)) return no('write_invalid');
      if (ch.protection === null) return OK;
      const others = (layout.protections ?? []).filter((p) => p.id !== ch.id).length;
      return others < PROTECTIONS_MAX && isProtection(ch.protection, ch.id, layout)
        ? OK
        : no('write_invalid');
    }
    case 'table': {
      if (typeof ch.id !== 'string' || !isAxisId(ch.id)) return no('write_invalid');
      if (ch.table === null) return OK;
      const others = (layout.tables ?? []).filter((t) => t.id !== ch.id).length;
      return others < TABLES_MAX &&
        isSheetTable(ch.table, ch.id, layout, refsOk) &&
        !tableOverlaps(layout, ch.table)
        ? tableClash(layout, ch.table)
          ? no('filter_overlaps_table')
          : OK
        : no('write_invalid');
    }
    case 'fview': {
      if (typeof ch.id !== 'string' || !isAxisId(ch.id)) return no('filter_invalid');
      if (ch.view === null) return OK;
      const others = (layout.filterViews ?? []).filter((x) => x.id !== ch.id).length;
      return others < FILTER_VIEWS_MAX && isSheetFilterView(ch.view, ch.id, refsOk)
        ? OK
        : no('filter_invalid');
    }
    case 'band':
      return typeof ch.id === 'string' &&
        isAxisId(ch.id) &&
        (ch.band === null ||
          (isBanding(ch.band, ch.id, layout) && !bandingOverlaps(layout, ch.band)))
        ? OK
        : no('write_invalid');
    case 'object':
      return typeof ch.id === 'string' && (ch.object === null || isSheetObject(ch.object, ch.id))
        ? OK
        : no('write_invalid');
    case 'print':
      return ch.print === null || isPrintSettings(ch.print) ? OK : no('write_invalid');
    case 'fruleOrder':
      return Array.isArray(ch.ids) && ch.ids.length <= FORMAT_RULES_MAX && ch.ids.every(isAxisId)
        ? OK
        : no('write_invalid');
    // Groups (grid-and-editing.md "Groups and the outline"): depths 0 to OUTLINE_DEPTH_MAX on lines by id.
    case 'depth': {
      const entries = isAxis(ch.axis) && isRecord(ch.depths) ? Object.entries(ch.depths) : null;
      if (!entries) return no('write_invalid');
      if (!entries.every(([id]) => isAxisId(id))) return no('axis_id_invalid');
      return entries.every(([, d]) => isDepth(d, 0)) ? OK : no('write_invalid');
    }
    case 'collapse':
      if (!isAxis(ch.axis) || !isDepth(ch.depth, 1) || typeof ch.collapsed !== 'boolean')
        return no('write_invalid');
      return isAxisId(ch.at) ? OK : no('axis_id_invalid');
    case 'controls':
      return isAxis(ch.axis) && typeof ch.after === 'boolean' ? OK : no('write_invalid');
    default:
      return no('write_invalid');
  }
}

const isAxis = (x: unknown) => x === 'r' || x === 'c';
const isRecord = (x: unknown): x is Record<string, unknown> =>
  typeof x === 'object' && x !== null && !Array.isArray(x);
const isDepth = (d: unknown, least: number) =>
  Number.isInteger(d) && (d as number) >= least && (d as number) <= OUTLINE_DEPTH_MAX;

function overlaps(a: { r1: number; c1: number; r2: number; c2: number }, b: typeof a): boolean {
  return a.r1 <= b.r2 && b.r1 <= a.r2 && a.c1 <= b.c2 && b.c1 <= a.c2;
}

// The sheet's shape after a write is within the limits of its kind (a Plan Sheet's by default).
export function sheetProblem(sheet: Sheet, limits: SheetLimits = SheetLimits.plan): Validation {
  const { layout } = sheet;
  if (layout.rows.length > limits.rows || layout.cols.length > limits.cols)
    return no('sheet_too_large');
  if (layout.rows.length === 0 || layout.cols.length === 0) return no('write_invalid');
  if (sheet.cells.size > limits.cells || sheetBytes(sheet) > limits.bytes) return no('sheet_full');
  const sized = Object.keys(layout.rowSize ?? {}).length + Object.keys(layout.colSize ?? {}).length;
  if (sized > limits.sizedAxes) return no('sheet_full');
  if (
    (layout.rules?.length ?? 0) > VALIDATION_RULES_MAX ||
    (layout.formatRules?.length ?? 0) > FORMAT_RULES_MAX ||
    (layout.bands?.length ?? 0) > BANDINGS_MAX
  )
    return no('rules_full');
  if (
    (layout.objects?.length ?? 0) > SHEET_OBJECTS_MAX ||
    sheetSlicers(layout).length > SLICERS_MAX
  )
    return no('objects_full');
  return mergeProblem(layout);
}

// The merges are within their cap and none overlaps another.
function mergeProblem(layout: SheetLayout): Validation {
  const merges = layout.merges ?? [];
  if (merges.length > SHEET_MERGES_MAX) return no('merge_invalid');
  const boxes = merges.map((m) => posRangeOf(layout, m));
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++)
      if (boxes[i] && boxes[j] && overlaps(boxes[i]!, boxes[j]!)) return no('merge_invalid');
  return OK;
}

// The sheet's shape after a write is within the limits, its merges aside (mergeProblem).
function limitsProblem(sheet: Sheet, limits: SheetLimits): Validation {
  return sheetProblem({ ...sheet, layout: { ...sheet.layout, merges: undefined } }, limits);
}

const refsOk = (refs: unknown[]) => refs.every(isStoredRef);

// Options for checking a write against the sheet's validation rules (data-validation.md "Where values are checked"):
// `checkRules` false for an undo, a redo and the writes stored as they are; `rangeValues` from the editor, which can
// work a Dropdown from a Range's options out, and `formulaAllows` a Custom Formula Is rule's answer (the api can do
// neither, so it skips those rules). `limits`: the sheet's kind's
// (SheetLimits), a Plan Sheet's by default.
export type WriteCheck = {
  checkRules?: boolean;
  locale?: string;
  rangeValues?: RangeValues;
  formulaAllows?: FormulaAllows;
  // The sheet a Dropdown from a Range reads, so a refusal names it (Sheet2!A2:A20).
  sourceOf?: RuleCtx['sourceOf'];
  limits?: SheetLimits;
  // Whether a pivot table's output holds (r, c), from a workbook that works it out (D612); the api checks anchors alone.
  pivotCellAt?: (r: number, c: number) => boolean;
};

// The first written value a Reject rule refuses, on the sheet as the write leaves it.
function rulesProblem(after: Sheet, write: SheetWrite, opts: WriteCheck): Validation {
  if (write.kind === 'title' || !after.layout.rules?.length) return OK;
  const layout = after.layout;
  const ix = layoutIndex(layout);
  const ctx = {
    locale: opts.locale ?? 'en-GB',
    layout,
    rangeValues: opts.rangeValues,
    formulaAllows: opts.formulaAllows,
    sourceOf: opts.sourceOf,
  };
  for (const ch of write.cells ?? []) {
    if (!ch.i) continue;
    const r = ix.rowPos.get(ch.r);
    const c = ix.colPos.get(ch.c);
    if (r === undefined || c === undefined) continue;
    const rule = validationRuleAt(layout, r, c);
    if (!rule || rule.warn) continue;
    if (!inputAllowed(rule, ch.i, ctx, { r, c }))
      return {
        ok: false,
        error: 'value_invalid',
        at: `${ch.r}:${ch.c}`,
        line: ruleMessage(rule, ctx),
      };
  }
  return OK;
}

// The first value or formula a write types into a pivot table: at an anchor of the sheet as the write leaves it, or in
// an output the caller works out (pivot-tables.md "Working with one", D612). A clear types nothing.
function pivotProblem(after: Sheet, write: SheetWrite, opts: WriteCheck): Validation {
  if (write.kind === 'title' || !write.cells?.length) return OK;
  const anchors = new Set(
    (after.layout.objects ?? []).flatMap((x) =>
      x.kind === 'pivot' ? [`${x.at.r}:${x.at.c}`] : [],
    ),
  );
  if (anchors.size === 0) return OK;
  const ix = opts.pivotCellAt ? layoutIndex(after.layout) : null;
  for (const ch of write.cells) {
    if (!ch.i) continue;
    const key = `${ch.r}:${ch.c}`;
    if (anchors.has(key)) return no('pivot_cell', key);
    const r = ix?.rowPos.get(ch.r);
    const c = ix?.colPos.get(ch.c);
    if (r !== undefined && c !== undefined && opts.pivotCellAt!(r, c)) return no('pivot_cell', key);
  }
  return OK;
}

// A write as sent: its own shape, then the sheet it would make.
export function validateWrite(sheet: Sheet, write: SheetWrite, opts: WriteCheck = {}): Validation {
  if (typeof write !== 'object' || write === null) return no('write_invalid');
  if (write.kind === 'title') {
    const t = typeof write.title === 'string' ? write.title.trim() : '';
    return t.length === 0 || t.length > SHEET_TITLE_MAX ? no('title_invalid') : OK;
  }
  if (write.kind !== 'cells' && write.kind !== 'layout') return no('write_invalid');
  const cells = write.cells ?? [];
  if (!Array.isArray(cells)) return no('write_invalid');
  if (cells.length > SHEET_WRITE_CELLS_MAX) return no('write_too_large');
  if (JSON.stringify(write).length > SHEET_WRITE_BYTES_MAX) return no('write_too_large');
  for (const ch of cells) {
    const v = cellChangeProblem(ch, opts.limits ?? SheetLimits.plan);
    if (!v.ok) return v;
  }
  if (write.kind === 'layout') {
    if (!Array.isArray(write.changes) || write.changes.length === 0 || write.changes.length > 100)
      return no('write_invalid');
    // Each change against the layout as the ones before it in the write leave it: an undo inserts rows back and
    // then names the range that lay across them, in one write.
    let layout = sheet.layout;
    for (const ch of write.changes) {
      const v = layoutChangeProblem(ch, layout);
      if (!v.ok) return v;
      layout = applyLayoutChange(layout, ch);
    }
  }
  // A write that grows nothing past the limits from a sheet already past them (an older, larger one) is let through.
  const after = applySheetWrite(sheet, write, { now: 0, by: NOBODY }).sheet;
  const grew =
    after.cells.size > sheet.cells.size ||
    after.layout.rows.length > sheet.layout.rows.length ||
    after.layout.cols.length > sheet.layout.cols.length ||
    (after.layout.merges?.length ?? 0) > (sheet.layout.merges?.length ?? 0) ||
    write.kind === 'cells';
  // A sheet always has a cell: a write that deletes every row or column (two people each deleting
  // half) is refused whether or not it grew anything.
  if (after.layout.rows.length === 0 || after.layout.cols.length === 0) return no('write_invalid');
  if (opts.checkRules !== false) {
    const v = rulesProblem(after, write, opts);
    if (!v.ok) return v;
    const p = pivotProblem(after, write, opts);
    if (!p.ok) return p;
  }
  const more =
    (after.layout.rules?.length ?? 0) > (sheet.layout.rules?.length ?? 0) ||
    (after.layout.formatRules?.length ?? 0) > (sheet.layout.formatRules?.length ?? 0) ||
    (after.layout.bands?.length ?? 0) > (sheet.layout.bands?.length ?? 0) ||
    (after.layout.objects?.length ?? 0) > (sheet.layout.objects?.length ?? 0);
  if (grew || more) {
    const v = limitsProblem(after, opts.limits ?? SheetLimits.plan);
    if (!v.ok) return v;
  }
  // Merges are judged by what the write did to them, grown or not: a reorder can pull a merge over another without
  // adding anything, and a sheet a sort once broke so (before sorts refused it) must still take its cells' edits.
  // Checked only when the merges or the lines they sit on changed.
  const moved =
    after.layout.merges !== sheet.layout.merges ||
    after.layout.rows !== sheet.layout.rows ||
    after.layout.cols !== sheet.layout.cols;
  if (moved) {
    const v = mergeProblem(after.layout);
    if (!v.ok && mergeProblem(sheet.layout).ok) return v;
    if (!v.ok && (after.layout.merges?.length ?? 0) > (sheet.layout.merges?.length ?? 0)) return v;
  }
  return OK;
}

// A whole new sheet (a create, a copy, a restore).
export function validateSheetCreate(
  sheet: Sheet,
  limits: SheetLimits = SheetLimits.plan,
): Validation {
  if (!isSheetId(sheet.id)) return no('write_invalid', 'id');
  const t = sheet.title.trim();
  if (t.length === 0 || t.length > SHEET_TITLE_MAX) return no('title_invalid');
  const { layout } = sheet;
  if (!layout.rows.every(isAxisId) || !layout.cols.every(isAxisId)) return no('axis_id_invalid');
  // Card tables a seed carries (a copied or restored sheet's), held to their stored shape.
  const tables = layout.cardTables;
  if (
    tables !== undefined &&
    (!Array.isArray(tables) ||
      tables.length > CARD_TABLES_MAX ||
      !tables.every((t) => isCardTable(t, (t as { id?: string })?.id ?? '')))
  )
    return no('write_invalid');
  // Named ranges a seed carries (a copied sheet's), held to what a write may set.
  const names = layout.names;
  if (
    names !== undefined &&
    (!Array.isArray(names) ||
      names.length > RANGE_NAMES_MAX ||
      !names.every(
        (x, i) =>
          typeof x?.name === 'string' &&
          rangeNameProblem(x.name, { ...layout, names: names.slice(0, i) }) === null &&
          [x.r1, x.r2].every((id) => layout.rows.includes(id)) &&
          [x.c1, x.c2].every((id) => layout.cols.includes(id)),
      ))
  )
    return no('write_invalid');
  // Tables a seed carries (a copied sheet's), held to what a write may set.
  const sheetTables = layout.tables;
  if (
    sheetTables !== undefined &&
    (!Array.isArray(sheetTables) ||
      sheetTables.length > TABLES_MAX ||
      !sheetTables.every((t, i) => {
        const id = (t as { id?: string })?.id ?? '';
        const before = { ...layout, tables: sheetTables.slice(0, i) };
        return isSheetTable(t, id, before) && !tableOverlaps(before, t);
      }))
  )
    return no('write_invalid');
  // Rules a seed carries (a copied sheet's), held to what a write may set.
  if (
    (layout.rules !== undefined &&
      (!Array.isArray(layout.rules) ||
        !layout.rules.every((x) =>
          isValidationRule(x, (x as { id?: string })?.id ?? '', layout, refsOk),
        ))) ||
    (layout.formatRules !== undefined &&
      (!Array.isArray(layout.formatRules) ||
        !layout.formatRules.every((x) =>
          isFormatRule(x, (x as { id?: string })?.id ?? '', layout, refsOk),
        ))) ||
    (layout.bands !== undefined &&
      (!Array.isArray(layout.bands) ||
        !layout.bands.every(
          (x) =>
            isBanding(x, (x as { id?: string })?.id ?? '', layout) && !bandingOverlaps(layout, x),
        ))) ||
    (layout.objects !== undefined &&
      (!Array.isArray(layout.objects) ||
        !layout.objects.every((x) => isSheetObject(x, (x as { id?: string })?.id ?? '')))) ||
    // The print settings a seed carries (a copied sheet's), held to what a write may set.
    (layout.print !== undefined && !isPrintSettings(layout.print))
  )
    return no('write_invalid');
  // The look a seed carries (Sheet Settings), held to what a write may set.
  if (
    !layoutChangeProblem(
      {
        k: 'options',
        ...(layout.showGrid === undefined ? {} : { showGrid: layout.showGrid as boolean }),
        ...(layout.showHeaders === undefined ? {} : { showHeaders: layout.showHeaders as boolean }),
        ...(layout.colWidth === undefined ? {} : { colWidth: layout.colWidth }),
        ...(layout.rowHeight === undefined ? {} : { rowHeight: layout.rowHeight }),
        ...(layout.setupPending === undefined
          ? {}
          : { setupPending: layout.setupPending as boolean }),
        ...(layout.tabColour === undefined ? {} : { tabColour: layout.tabColour }),
        ...(layout.hidden === undefined ? {} : { hidden: layout.hidden as boolean }),
      },
      layout,
    ).ok ||
    (layout.showGrid !== undefined && layout.showGrid !== false) ||
    (layout.showHeaders !== undefined && layout.showHeaders !== false) ||
    (layout.setupPending !== undefined && layout.setupPending !== true) ||
    (layout.hidden !== undefined && layout.hidden !== true)
  )
    return no('write_invalid');
  if (
    new Set(layout.rows).size !== layout.rows.length ||
    new Set(layout.cols).size !== layout.cols.length
  )
    return no('axis_id_invalid');
  for (const [key, cell] of sheet.cells) {
    if (cell.input) {
      if (!validInput(cell.input)) return no('write_invalid', key);
      const p = inputProblem(cell.input, limits);
      if (p) return no(p, key);
    }
    if (cell.format && !validFormat(cell.format)) return no('format_invalid', key);
    if (cell.note !== undefined) {
      const p = noteProblem(cell.note);
      if (p) return no(p, key);
    }
  }
  return sheetProblem(sheet, limits);
}
