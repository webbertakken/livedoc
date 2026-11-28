// Setup Sheet (docs/specs/029-sheets/sheet.md "Setup Sheet"): plain starts (a test's rows), the looks
// it can take, and the one write that sets it up (the start, the look, the freeze, the sizes, and setup done).
// Pure.
import { appendAxis } from './commands-axis';
import { cellKey, type Border, type Sheet } from './sheet';
import { SHEET_ROWS_MAX } from './limits';
import type { Rand } from './ids';
import { readTypedInput } from './typed-input';
import type { CellChange, SheetWrite } from './store';
import type { LayoutChange } from './store-layout';
import type { FormatPatch } from './format';
import type { Workbook } from './engine/workbook';

// A cell of a start: text read as typed in en-GB (a number, a date, `=` a formula), literal text, or a number (a date
// serial when `date`).
export type StarterCell = string | { s: string } | { n: number; date?: true } | null;

export type SheetStarter = {
  // The first row is the header.
  rows: StarterCell[][];
  // Column widths in px, from A.
  widths?: number[];
  // The last row is a total (drawn bold).
  total?: true;
  // A column's number format (the amount column's two decimals).
  formats?: { col: number; patch: FormatPatch }[];
};

export const SHEET_LOOKS = ['plain', 'header', 'banded', 'boxed', 'minimal'] as const;
export type SheetLook = (typeof SHEET_LOOKS)[number];

export const SHEET_CELL_SIZES = {
  compact: { width: 100, height: 24 },
  default: { width: 120, height: 28 },
  roomy: { width: 160, height: 36 },
} as const;
export type SheetCellSize = keyof typeof SHEET_CELL_SIZES;

// The tints a look uses, for a light or a dark canvas: fixed once set, as any cell colour.
const TINTS = {
  light: {
    head: '#e0f2fe',
    headInk: '#0c4a6e',
    band: '#f8fafc',
    bandInk: '#0f172a',
    line: '#cbd5e1',
  },
  dark: {
    head: '#1f3a56',
    headInk: '#e0f2fe',
    band: '#1a2433',
    bandInk: '#e2e8f0',
    line: '#475569',
  },
} as const;

export type SheetSetup = {
  start: SheetStarter | null;
  look: SheetLook;
  freezeHeader: boolean;
  size: SheetCellSize;
  dark: boolean;
};

// The one write that sets a sheet up: rows grown to fit, the start's cells read as typed, the look's formats, the
// freeze, the widths and sizes, and setup done. Null when the sheet is gone or a start's formula cannot be read.
export function setupWrite(
  wb: Workbook,
  sheetId: string,
  setup: SheetSetup,
  rand: Rand = Math.random,
): SheetWrite | null {
  const sheet = wb.sheet(sheetId);
  if (!sheet) return null;
  const size = SHEET_CELL_SIZES[setup.size];
  const rows = (setup.start?.rows ?? []).slice(0, SHEET_ROWS_MAX);
  const { changes, rowIds, read } = grownFor(wb, sheet, rows.length, rand);
  const colIds = sheet.layout.cols;
  const tint = setup.dark ? TINTS.dark : TINTS.light;
  const width = Math.min(colIds.length, Math.max(0, ...rows.map((r) => r.length)));
  const thin: Border = { w: 1, s: 'solid', c: tint.line };
  const cells: CellChange[] = [];
  for (let i = 0; i < rows.length; i++) {
    const r = rowIds[i];
    if (!r) break;
    const head = i === 0;
    const total = setup.start?.total && i === rows.length - 1;
    for (let j = 0; j < width; j++) {
      const c = colIds[j]!;
      const v = rows[i]![j] ?? null;
      const ch: CellChange = { r, c };
      if (v !== null) {
        const got = read(v, r, c);
        if (!got) return null;
        ch.i = got.i;
        if (got.f) ch.f = got.f;
      }
      const f: FormatPatch = { ...(ch.f ?? {}) };
      if (!head)
        for (const x of setup.start?.formats ?? []) if (x.col === j) Object.assign(f, x.patch);
      if ((head || total) && setup.look !== 'plain') f.b = true;
      if (head && ['header', 'banded', 'boxed'].includes(setup.look))
        Object.assign(f, { bg: tint.head, fc: tint.headInk });
      if (setup.look === 'banded' && !head && i % 2 === 0)
        Object.assign(f, { bg: tint.band, fc: tint.bandInk });
      if (setup.look === 'boxed') Object.assign(f, { bt: thin, br: thin, bb: thin, bl: thin });
      if (Object.keys(f).length) ch.f = f;
      if (ch.i !== undefined || ch.f) cells.push(ch);
    }
  }
  changes.push(setupOptions(setup.look, setup.size));
  if (setup.freezeHeader && rows.length > 1) changes.push({ k: 'freeze', rows: 1 });
  // A start's widths, grown with the cell size (a Roomy sheet's columns are wider too).
  const scale = size.width / SHEET_CELL_SIZES.default.width;
  (setup.start?.widths ?? []).forEach((px, j) => {
    const c = colIds[j];
    if (c) changes.push({ k: 'size', axis: 'c', ids: [c], px: Math.round(px * scale) });
  });
  return { kind: 'layout', changes, cells };
}

// The setup's own options: setup done, the cell size, and Minimal's gridlines off.
export function setupOptions(look: SheetLook, sizeId: SheetCellSize): LayoutChange {
  return {
    k: 'options',
    setupPending: false,
    ...cellSizeDefaults(sizeId),
    ...(look === 'minimal' ? { showGrid: false } : {}),
  };
}

// The sheet's default column width and row height for a cell size (Setup Sheet's, Sheet Settings' Cells): the
// Default size's as none of their own.
export function cellSizeDefaults(sizeId: SheetCellSize): {
  colWidth: number | null;
  rowHeight: number | null;
} {
  const size = SHEET_CELL_SIZES[sizeId];
  return {
    colWidth: size.width === SHEET_CELL_SIZES.default.width ? null : size.width,
    rowHeight: size.height === SHEET_CELL_SIZES.default.height ? null : size.height,
  };
}

// The cell size a sheet's defaults make, or null when they match none (set by hand).
export function cellSizeOf(layout: {
  colWidth?: number;
  rowHeight?: number;
}): SheetCellSize | null {
  const w = layout.colWidth ?? SHEET_CELL_SIZES.default.width;
  const h = layout.rowHeight ?? SHEET_CELL_SIZES.default.height;
  const ids = Object.keys(SHEET_CELL_SIZES) as SheetCellSize[];
  return (
    ids.find((id) => SHEET_CELL_SIZES[id].width === w && SHEET_CELL_SIZES[id].height === h) ?? null
  );
}

// A start's cell read as written into a cell: its input and the format its reading hints (a date, a percent), or
// null when a formula cannot be read.
type StarterRead = (
  v: Exclude<StarterCell, null>,
  r: string,
  c: string,
) => { i: CellChange['i']; f?: FormatPatch } | null;

// The rows a setup grows the sheet by to hold `need` rows (within the limit), and a reader for its cells that knows
// those rows (a formula naming a row only the growth makes still reads).
export function grownFor(
  wb: Workbook,
  sheet: Sheet,
  need: number,
  rand: Rand,
): { changes: LayoutChange[]; rowIds: string[]; read: StarterRead } {
  const changes: LayoutChange[] = [];
  let rowIds = sheet.layout.rows;
  const room = wb.room(sheet.id);
  const short = Math.min(need - rowIds.length, room.rows);
  if (short > 0) {
    const grown = appendAxis(sheet, 'r', short, room, rand);
    if (grown?.kind === 'layout') {
      changes.push(...grown.changes);
      rowIds = [...rowIds, ...(grown.changes[0] as { ids: string[] }).ids];
    }
  }
  const base = wb.ctxFor(sheet.id);
  const ctx = changes.length
    ? { ...base, own: { ...base.own, layout: { ...base.own.layout, rows: rowIds } } }
    : base;
  const read: StarterRead = (v, r, c) => {
    if (typeof v === 'string') {
      const got = readTypedInput(
        v,
        'en-GB',
        ctx,
        sheet.cells.get(cellKey(r, c))?.format?.nf === 'text',
      );
      if (got.kind === 'invalid') return null;
      return {
        i: got.kind === 'clear' ? null : got.input,
        ...(got.kind === 'value' && got.hint ? { f: { nf: got.hint.nf } } : {}),
      };
    }
    if ('s' in v) return { i: { s: v.s } };
    return { i: { n: v.n }, ...(v.date ? { f: { nf: 'date' } } : {}) };
  };
  return { changes, rowIds: [...rowIds], read };
}

// Clear Sheet (sheet.md "Sheet Settings"): the sheet back to how a placed one starts, as one change: every cell and
// format gone, sizes, hidden lines, groups, freeze, merges, filter and its look back to the defaults, and
// awaiting setup again (the Setup Sheet card shows). Its rows and columns stay where they are.
export function resetSheetWrite(sheet: Sheet): SheetWrite {
  const { layout } = sheet;
  const changes: LayoutChange[] = [];
  const rowSized = Object.keys(layout.rowSize ?? {});
  const colSized = Object.keys(layout.colSize ?? {});
  if (rowSized.length) changes.push({ k: 'size', axis: 'r', ids: rowSized, px: null });
  if (colSized.length) changes.push({ k: 'size', axis: 'c', ids: colSized, px: null });
  if (layout.hiddenRows?.length)
    changes.push({ k: 'hide', axis: 'r', ids: [...layout.hiddenRows], hidden: false });
  if (layout.hiddenCols?.length)
    changes.push({ k: 'hide', axis: 'c', ids: [...layout.hiddenCols], hidden: false });
  // Groups: every line out of them, nothing collapsed, the controls back before their groups.
  for (const axis of ['r', 'c'] as const) {
    const depths = axis === 'r' ? layout.rowDepth : layout.colDepth;
    if (depths)
      changes.push({
        k: 'depth',
        axis,
        depths: Object.fromEntries(Object.keys(depths).map((id) => [id, 0])),
      });
    for (const m of (axis === 'r' ? layout.rowCollapsed : layout.colCollapsed) ?? [])
      changes.push({ k: 'collapse', axis, at: m.at, depth: m.depth, collapsed: false });
    if (layout.controlsAfter?.[axis]) changes.push({ k: 'controls', axis, after: false });
  }
  if (layout.frozenRows || layout.frozenCols) changes.push({ k: 'freeze', rows: 0, cols: 0 });
  if (layout.merges?.length) changes.push({ k: 'merges', merges: [] });
  if (layout.filter) changes.push({ k: 'filter', filter: null });
  for (const x of layout.filterViews ?? []) changes.push({ k: 'fview', id: x.id, view: null });
  for (const x of layout.names ?? []) changes.push({ k: 'name', name: x.name, range: null });
  for (const x of layout.rules ?? []) changes.push({ k: 'vrule', id: x.id, rule: null });
  for (const x of layout.formatRules ?? []) changes.push({ k: 'frule', id: x.id, rule: null });
  for (const x of layout.bands ?? []) changes.push({ k: 'band', id: x.id, band: null });
  changes.push({
    k: 'options',
    showGrid: true,
    showHeaders: true,
    colWidth: null,
    rowHeight: null,
    setupPending: true,
  });
  const cells: CellChange[] = [...sheet.cells.keys()].map((key) => {
    const i = key.indexOf(':');
    return { r: key.slice(0, i), c: key.slice(i + 1), i: null, f: null };
  });
  return { kind: 'layout', changes, cells };
}
