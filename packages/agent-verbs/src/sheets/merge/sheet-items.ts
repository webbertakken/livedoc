// What a spreadsheet merge does not apply (docs/specs/027-repositories/native-files.md "A spreadsheet", both moved:
// "Every other kind of change"): each kind of change the file holds against the base (against LiveDoc when baseless)
// other than its rows and cells, by sheet. Both are compared by what they mean: rows by their readings, columns by
// place, ids by their order, so a file saved again unchanged lists nothing and a row added moves nothing.
import { canonicalJson, type SheetLayout } from '@livedoc/sheets';
import type { SheetSide } from './sheet-sides';

/** A change not applied: its kind, as the report names it, and its sheet. */
export type SheetItem = { kind: string; at?: string };

type Layout = Partial<Record<keyof SheetLayout, unknown>>;

// The layout's parts by the item each is; the rest (rows, columns, a placed sheet, card tables) never one.
const LAYOUT_ITEMS: readonly (readonly [string, readonly (keyof SheetLayout)[]])[] = [
  [
    'layout',
    [
      'rowSize',
      'colSize',
      'hiddenRows',
      'hiddenCols',
      'rowDepth',
      'colDepth',
      'rowCollapsed',
      'colCollapsed',
      'controlsAfter',
      'frozenRows',
      'frozenCols',
      'merges',
      'filter',
      'filterViews',
      'showGrid',
      'showHeaders',
      'colWidth',
      'rowHeight',
      'tabColour',
      'hidden',
    ],
  ],
  ['validation', ['rules']],
  ['conditional formatting', ['formatRules']],
  ['named ranges', ['names']],
  ['protection', ['protections']],
  ['print settings', ['print']],
  ['an element', ['tables', 'bands']],
];

// Each object kind by the item it is.
const OBJECT_ITEMS: readonly (readonly [string, string])[] = [
  ['chart', 'a chart'],
  ['image', 'a picture'],
  ['pivot', 'a pivot table'],
  ['slicer', 'an element'],
];

/**
 * A side's parts as they mean: a row id read as its row's reading (with how many alike rows come before it), a row
 * past the used ones by its distance past them, a column id as its place, every other id (`id` members, and where
 * they are named) by the order it is first met.
 */
export function meaningOf(side: SheetSide): (value: unknown) => unknown {
  const { rows, cols } = side.sheet.layout;
  const seen = new Map<string, number>();
  const rowPlace = (id: string, i: number) => {
    const reading = i < side.rows ? side.readings[i]! : `past ${i - side.rows}`;
    const n = seen.get(reading) ?? 0;
    seen.set(reading, n + 1);
    return [id, `row ${reading} ${n}`] as const;
  };
  const places = new Map<string, string>([
    ...rows.map(rowPlace),
    ...cols.map((id, i) => [id, `col ${i}`] as const),
  ]);
  const ids = new Map<string, string>();
  const collect = (value: unknown): void => {
    if (Array.isArray(value)) return value.forEach(collect);
    if (value === null || typeof value !== 'object') return;
    for (const [key, v] of Object.entries(value)) {
      if (key === 'id' && typeof v === 'string' && !ids.has(v)) ids.set(v, `#${ids.size}`);
      collect(v);
    }
  };
  const name = (s: string) => places.get(s) ?? ids.get(s) ?? s;
  const read = (value: unknown): unknown => {
    if (typeof value === 'string') return name(value);
    if (Array.isArray(value)) return value.map(read);
    if (value === null || typeof value !== 'object') return value;
    return Object.fromEntries(Object.entries(value).map(([key, v]) => [name(key), read(v)]));
  };
  return (value) => {
    collect(value);
    return read(value);
  };
}

// A layout without its lines and what no file holds.
function partsOf(layout: SheetLayout): Layout {
  const { rows: _rows, cols: _cols, setupPending: _setup, cardTables: _cards, ...rest } = layout;
  return rest;
}

// Each cell's note by its row's reading and its column, so rows added elsewhere move none.
function notesOf(side: SheetSide): string {
  const notes: string[] = [];
  for (let r = 0; r < side.rows; r++)
    for (let c = 0; c < side.cols; c++) {
      const note = side.cellAt(r, c)?.note;
      if (note !== undefined) notes.push(canonicalJson([side.readings[r], c, note]));
    }
  return notes.sort().join('\n');
}

/** Each kind of change the file holds on a sheet against the other side, once a kind. */
export function sheetItems(other: SheetSide, file: SheetSide): SheetItem[] {
  const at = file.sheet.title;
  const wasMeant = meaningOf(other);
  const nowMeant = meaningOf(file);
  const was = wasMeant(partsOf(other.sheet.layout)) as Layout;
  const now = nowMeant(partsOf(file.sheet.layout)) as Layout;
  const kinds = new Set<string>();
  for (const [kind, keys] of LAYOUT_ITEMS)
    if (keys.some((k) => canonicalJson(was[k]) !== canonicalJson(now[k]))) kinds.add(kind);
  const objects = (layout: Layout, kind: string) =>
    canonicalJson(((layout.objects ?? []) as { kind: string }[]).filter((o) => o.kind === kind));
  for (const [kind, item] of OBJECT_ITEMS)
    if (objects(was, kind) !== objects(now, kind)) kinds.add(item);
  // LiveDoc's sheets carry no threads here, so a baseless merge lists every thread the file holds.
  const threads = (side: SheetSide, meant: (v: unknown) => unknown) =>
    canonicalJson(meant(side.sheet.threads ?? []));
  if (threads(other, wasMeant) !== threads(file, nowMeant)) kinds.add('a comment');
  if (notesOf(other) !== notesOf(file)) kinds.add('a note');
  return [...kinds].map((kind) => ({ kind, at }));
}
