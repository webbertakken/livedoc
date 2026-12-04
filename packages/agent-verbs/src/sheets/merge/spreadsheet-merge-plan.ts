// A spreadsheet changed in its file and in LiveDoc, merged (docs/specs/027-repositories/native-files.md "A
// spreadsheet", both moved): sheet by sheet, a sheet being the same sheet on each side by its name, its rows three
// ways, then its cells; every other kind of change the file holds an item not applied. Pure: the plan names each
// sheet's writes, at the revision it read, each conflict noted and each item.
import {
  carryFormula,
  formatA1,
  insertIds,
  SheetLimits,
  sheetFromJson,
  sheetsCtxOf,
  type CellChange,
  type CellInput,
  type LayoutChange,
  type PlaceMap,
  type Sheet,
  type SheetWrite,
} from '@livedoc/sheets';
import { changeAt, mergeCell, noteAdded, type CellMerged } from './sheet-cells';
import { sheetItems, type SheetItem } from './sheet-items';
import { mergeRows, type RowsMerged } from './sheet-rows';
import { readSides, type MergeSheet, type SheetSide } from './sheet-sides';

/** LiveDoc's sheet as it stands, with the revision the merge read. */
export type LiveSheet = MergeSheet & { rev: number };

export type SpreadsheetMergeInput = {
  // The file's sheets at the revision recorded (null: no base found, a baseless merge).
  base: readonly MergeSheet[] | null;
  file: readonly MergeSheet[];
  live: readonly LiveSheet[];
  // The file's path, as its notes name it.
  path: string;
  newRowId: () => string;
};

/** One sheet's writes, as one strict sheet changeset at the revision read. */
export type SheetMergeWrites = { sheetId: string; rev: number; writes: SheetWrite[] };

export type SpreadsheetMergePlan = {
  sheets: SheetMergeWrites[];
  // Each cell both changed differently, by `<sheet>!<cell>` where LiveDoc holds it after the merge.
  conflicts: string[];
  unapplied: SheetItem[];
  baseless: boolean;
};

type Paired = {
  live: SheetSide;
  rev: number;
  file: SheetSide;
  base: SheetSide | null;
  rows: RowsMerged;
  // The rows LiveDoc holds once the merge's rows are in, and the file's rows by the id each is there.
  merged: string[];
  fileRows: Map<number, string>;
  inserted: { after: string | null; ids: string[]; file: number[] }[];
};

const titled = (sides: readonly SheetSide[]) =>
  new Map(sides.map((s) => [s.sheet.title.toLowerCase(), s]));

const changed = (one: SheetSide, other: SheetSide) =>
  one.readings.join('\n') !== other.readings.join('\n') || sheetItems(one, other).length > 0;

/** The sheets only one side holds, or in another order: one item each. */
function sheetChanges(other: readonly SheetSide[], file: readonly SheetSide[]): SheetItem[] {
  const names = (sides: readonly SheetSide[]) => sides.map((s) => s.sheet.title.toLowerCase());
  const was = names(other);
  const now = names(file);
  const items = [
    ...other.filter((s) => !now.includes(s.sheet.title.toLowerCase())),
    ...file.filter((s) => !was.includes(s.sheet.title.toLowerCase())),
  ].map((s) => ({ kind: 'a sheet', at: s.sheet.title }));
  const both = (list: string[], from: string[]) => list.filter((n) => from.includes(n));
  const order = both(now, was);
  const moved = order.find((n, i) => both(was, now)[i] !== n);
  if (moved)
    items.push({
      kind: 'a sheet',
      at: file.find((s) => s.sheet.title.toLowerCase() === moved)!.sheet.title,
    });
  return items;
}

function pairRows(
  live: SheetSide,
  rows: RowsMerged,
  newRowId: () => string,
): Pick<Paired, 'merged' | 'fileRows' | 'inserted'> {
  const ids = live.sheet.layout.rows;
  const gone = new Set(rows.deletes.map((i) => ids[i]!));
  const inserted = rows.inserts.map(({ after, file }) => ({
    after: after < 0 ? null : ids[after]!,
    ids: file.map(() => newRowId()),
    file,
  }));
  let merged = ids.filter((id) => !gone.has(id));
  for (const run of inserted) merged = insertIds(merged, run.after, run.ids);
  const fileRows = new Map<number, string>();
  for (const pair of rows.pairs) fileRows.set(pair.file, ids[pair.live]!);
  for (const run of inserted) run.file.forEach((f, i) => fileRows.set(f, run.ids[i]!));
  return { merged, fileRows, inserted };
}

/** Where the file's places are in LiveDoc once merged: paired sheets, their rows, columns by place. */
function placesOf(paired: readonly Paired[]): PlaceMap {
  const byFile = new Map(paired.map((p) => [p.file.sheet.id, p]));
  const index = new Map(
    paired.map((p) => [p.live.sheet.id, new Map(p.merged.map((id, i) => [id, i]))]),
  );
  return {
    sheet: (id) => byFile.get(id)?.live.sheet.id ?? null,
    row: (id, r) => {
      const p = byFile.get(id)!;
      const at = index.get(p.live.sheet.id)!;
      const own = p.fileRows.get(r);
      if (own !== undefined) return at.get(own)!;
      // A row past the file's used rows follows the last of them by its distance past it.
      const last = p.fileRows.get(p.file.rows - 1);
      if (r < p.file.rows || last === undefined) return null;
      return at.get(last)! + (r - p.file.rows + 1);
    },
    col: (_id, c) => c,
  };
}

export function planSpreadsheetMerge(input: SpreadsheetMergeInput): SpreadsheetMergePlan {
  const base = input.base ? readSides(input.base) : null;
  const file = readSides(input.file);
  const live = readSides(input.live);
  const revs = new Map(input.live.map((s) => [s.id, s.rev]));
  const plan: SpreadsheetMergePlan = { sheets: [], conflicts: [], unapplied: [], baseless: !base };
  plan.unapplied.push(...sheetChanges(base ?? live, file));
  const liveBy = titled(live);
  const baseBy = base && titled(base);
  const paired: Paired[] = [];
  for (const f of file) {
    const name = f.sheet.title.toLowerCase();
    const b = baseBy?.get(name) ?? null;
    const l = liveBy.get(name);
    if (baseBy && !b) continue;
    // A sheet LiveDoc removed that the file changed is an item; one it left as the base had it, nothing.
    if (!l) {
      if (b && changed(b, f)) plan.unapplied.push({ kind: 'a sheet', at: f.sheet.title });
      continue;
    }
    const other = b ?? l;
    const items = sheetItems(other, f);
    if (other.cols !== f.cols) items.unshift({ kind: 'columns', at: f.sheet.title });
    plan.unapplied.push(...items);
    if (other.cols !== f.cols) continue;
    const rows = mergeRows(b, l, f);
    if (rows.rowsPast) plan.unapplied.push({ kind: 'rows', at: f.sheet.title });
    paired.push({
      live: l,
      rev: revs.get(l.sheet.id)!,
      file: f,
      base: b,
      rows,
      ...pairRows(l, rows, input.newRowId),
    });
  }
  const place = placesOf(paired);
  const mergedSheets = new Map<string, Sheet>(
    input.live.map((s, i) => {
      const p = paired.find((x) => x.live.sheet.id === s.id);
      const layout = p ? { ...s.layout, rows: p.merged } : s.layout;
      return [
        s.id,
        sheetFromJson({
          ...s,
          layout,
          tabId: s.id,
          createdAt: i,
          updatedAt: 0,
          updatedBy: { id: '', name: '', color: '' },
        }),
      ];
    }),
  );
  for (const p of paired) {
    const to = sheetsCtxOf(mergedSheets, p.live.sheet.id, SheetLimits.spreadsheet.input);
    const at = (rowId: string, c: number) =>
      `${p.live.sheet.title}!${formatA1(p.merged.indexOf(rowId), c)}`;
    // A file's input as LiveDoc reads it: a formula carried to LiveDoc's places, none when it cannot be.
    const carried = (
      value: CellInput | null | undefined,
      where: string,
    ): CellInput | null | undefined => {
      if (!value || !('f' in value)) return value;
      const f = carryFormula(value.f, p.file.ctx, to, place);
      if (f) return { f };
      plan.unapplied.push({ kind: 'a formula', at: where });
      return undefined;
    };
    const cells: CellChange[] = [];
    // Each cell noted, once in the report however many of its parts clash.
    const noted = new Map<string, { r: string; c: number; words: string[] }>();
    const note = (r: string, c: number, words: string) => {
      const key = `${r}\n${c}`;
      const entry = noted.get(key) ?? { r, c, words: [] };
      if (!noted.has(key)) {
        noted.set(key, entry);
        plan.conflicts.push(at(r, c));
      }
      entry.words.push(`Not applied from ${input.path}: ${words}`);
    };
    const cols = Math.max(p.base?.cols ?? 0, p.live.cols, p.file.cols);
    const colIds = p.live.sheet.layout.cols;
    for (const pair of p.rows.pairs) {
      const r = p.live.sheet.layout.rows[pair.live]!;
      for (let c = 0; c < cols && c < colIds.length; c++) {
        const merged: CellMerged = mergeCell({
          base: pair.base === null ? undefined : p.base!.cellAt(pair.base, c),
          live: p.live.cellAt(pair.live, c),
          file: p.file.cellAt(pair.file, c),
          baseless: !p.base,
        });
        const i = carried(merged.input, at(r, c));
        const change = changeAt(r, colIds[c]!, { i, f: merged.format });
        if (change) cells.push(change);
        for (const words of merged.noted) note(r, c, words);
      }
    }
    for (const run of p.inserted)
      run.file.forEach((fr, k) => {
        const r = run.ids[k]!;
        for (let c = 0; c < p.file.cols && c < colIds.length; c++) {
          const cell = p.file.cellAt(fr, c);
          const i = carried(cell?.input, at(r, c));
          const change = cell && changeAt(r, colIds[c]!, { i, f: cell.format });
          if (change) cells.push(change);
        }
      });
    for (const lost of p.rows.lost) {
      const rows = p.live.sheet.layout.rows;
      const r = rows[Math.min(lost.live, rows.length - 1)]!;
      const words = lost.file ? `rows ${lost.file.from + 1}-${lost.file.to}` : 'removed';
      note(r, 0, words);
    }
    for (const { r, c, words } of noted.values()) {
      const held = p.live.cellAt(p.live.sheet.layout.rows.indexOf(r), c)?.note ?? '';
      const n = words.reduce((note, w) => noteAdded(note, w), held);
      if (n === held) continue;
      const written = cells.find((x) => x.r === r && x.c === colIds[c]);
      if (written) written.n = n;
      else cells.push({ r, c: colIds[c]!, n });
    }
    const layout: LayoutChange[] = [
      ...(p.rows.deletes.length
        ? [
            {
              k: 'deleteRows' as const,
              ids: p.rows.deletes.map((i) => p.live.sheet.layout.rows[i]!),
            },
          ]
        : []),
      ...p.inserted.map((run) => ({ k: 'insertRows' as const, after: run.after, ids: run.ids })),
    ];
    const writes: SheetWrite[] = [
      ...(layout.length ? [{ kind: 'layout' as const, changes: layout }] : []),
      ...(cells.length ? [{ kind: 'cells' as const, cells }] : []),
    ];
    if (writes.length) plan.sheets.push({ sheetId: p.live.sheet.id, rev: p.rev, writes });
  }
  return plan;
}
