// Merging and splitting cells, suggested (docs/specs/034-text-documents/review.md "Merging and splitting cells"): the
// merged cell carries the merge (`cellMerge`) with every cell it replaced, the split cell the split (`cellSplit`) with
// its attributes before, and a split's new cells an insertion of the split's id. Read here, and how rejecting a merge
// puts its cells back: one plan, applied to the live state when settling and to the plain reading the room's judge
// compares.
import * as Y from 'yjs';
import { TEXT_DOCUMENT_TABLE_MAX_COLUMNS, TEXT_DOCUMENT_TABLE_MAX_ROWS } from '../model/tables';
import {
  CELL_MERGE,
  CELL_OWN_ATTRIBUTES,
  CELL_SPLIT,
  INSERTION_MARK,
  TABLE_CELL,
  TABLE_HEADER,
  TABLE_ROW,
} from './live-names';
import { isSuggestionMark, isWellFormedMark, type SuggestionMark } from './live-suggestion-marks';
import { isObject } from './live-values';
import { placed } from './live-table-spans';

type Attributes = Readonly<Record<string, unknown>>;

/** A cell left out of a merge as empty: its one empty paragraph's element and attributes. */
export type MergedCellWriting = { readonly element: string; readonly attributes: Attributes };

/** One cell a merge replaced, in the order merging reads them (by row, then column); the first is the merged cell. */
export type MergedCellBefore = {
  /** Where it stood from the merged cell: rows down, columns across. */
  readonly row: number;
  readonly column: number;
  /** A header cell (`table_header`) or not. */
  readonly header: boolean;
  /** Its own attributes ({@link CELL_OWN_ATTRIBUTES}). */
  readonly attributes: Attributes;
  /** How many of the merged cell's blocks, in order, are its writing; none for a cell left out as empty. */
  readonly blocks: number;
  /** A cell left out as empty: its writing, put back on Reject. */
  readonly writing?: MergedCellWriting;
};

export type CellMergeMark = SuggestionMark & {
  readonly before: { readonly cells: readonly MergedCellBefore[] };
};
export type CellSplitMark = SuggestionMark & {
  readonly before: { readonly attributes: Attributes };
};

/** The most cells one merge replaces: a whole table's places. */
export const CELL_MERGE_CELLS_MAX = TEXT_DOCUMENT_TABLE_MAX_ROWS * TEXT_DOCUMENT_TABLE_MAX_COLUMNS;

const OWN = new Set<string>(CELL_OWN_ATTRIBUTES);

const isIndex = (value: unknown, below: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value < below;

/** Whether attributes hold only a cell's own. */
const isOwnAttributes = (value: unknown): value is Attributes =>
  isObject(value) && Object.keys(value).every((name) => OWN.has(name));

function isMergedCellBefore(value: unknown): value is MergedCellBefore {
  if (!isObject(value)) return false;
  const { row, column, header, attributes, blocks, writing } = value;
  const wellWritten =
    writing === undefined ||
    (isObject(writing) && typeof writing.element === 'string' && isObject(writing.attributes));
  return (
    isIndex(row, TEXT_DOCUMENT_TABLE_MAX_ROWS) &&
    isIndex(column, TEXT_DOCUMENT_TABLE_MAX_COLUMNS) &&
    typeof header === 'boolean' &&
    isOwnAttributes(attributes) &&
    isIndex(blocks, Number.MAX_SAFE_INTEGER) &&
    wellWritten &&
    (blocks === 0) === (writing !== undefined)
  );
}

/** Whether a value is a merge's mark as a person's editor writes it: the first cell the merged one, each place once. */
export function isWellFormedCellMerge(value: unknown): value is CellMergeMark {
  if (!isWellFormedMark(value)) return false;
  const before = (value as { before?: unknown }).before;
  const cells = isObject(before) ? before.cells : undefined;
  if (!Array.isArray(cells) || cells.length < 2 || cells.length > CELL_MERGE_CELLS_MAX)
    return false;
  if (!cells.every(isMergedCellBefore)) return false;
  const places = new Set(cells.map((cell) => `${cell.row}:${cell.column}`));
  return places.size === cells.length && cells[0]!.row === 0 && cells[0]!.column === 0;
}

/** Whether a value is a split's mark as a person's editor writes it. */
export function isWellFormedCellSplit(value: unknown): value is CellSplitMark {
  if (!isWellFormedMark(value)) return false;
  const before = (value as { before?: unknown }).before;
  return isObject(before) && isOwnAttributes(before.attributes);
}

const isCell = (node: unknown): node is Y.XmlElement =>
  node instanceof Y.XmlElement && (node.nodeName === TABLE_CELL || node.nodeName === TABLE_HEADER);
const isRow = (node: unknown): node is Y.XmlElement =>
  node instanceof Y.XmlElement && node.nodeName === TABLE_ROW;

/**
 * Whether a cell is one a split put in: its insertion's id is a split's on a cell of its table. A split's new cells
 * are the split's, never a column's: settling them neither shrinks a merged cell nor widens the table.
 */
export function isSplitNewCell(cell: Y.XmlElement): boolean {
  const insertion = cell.getAttribute(INSERTION_MARK) as unknown;
  if (!isCell(cell) || !isSuggestionMark(insertion)) return false;
  const table = cell.parent?.parent;
  if (!(table instanceof Y.XmlElement)) return false;
  return table
    .toArray()
    .filter(isRow)
    .some((row) =>
      row.toArray().some((other) => {
        const split = isCell(other) ? (other.getAttribute(CELL_SPLIT) as unknown) : undefined;
        return isSuggestionMark(split) && split.id === insertion.id;
      }),
    );
}

/** What Reject of a merge says (review.md "Merging and splitting cells"). */
export type CellRejectNotice = 'merge-changed' | 'merge-stays';

/** A cell Reject puts back: in which row, before which of that row's cells, and its writing. */
export type RestoredCell = {
  readonly row: Y.XmlElement;
  /** The index among the row's children it goes in at, as the row stands. */
  readonly at: number;
  /** Its column in the table's grid: cells going into one row go in from the last column back. */
  readonly column: number;
  readonly header: boolean;
  readonly attributes: Attributes;
  /** The merged cell's blocks that are its writing; none where `writing` (or an empty paragraph) is. */
  readonly blocks: readonly Y.XmlElement[];
  readonly writing?: MergedCellWriting;
};

/** How rejecting a merge goes: the cells put back, or the merge staying where the table has no places for them. */
export type MergeRejectPlan =
  | { readonly kind: 'stays'; readonly notice: 'merge-stays' }
  | {
      readonly kind: 'restore';
      /** The merged cell: its attributes before, the blocks it keeps, and its writing where it was left out empty. */
      readonly merged: {
        readonly attributes: Attributes;
        readonly blocks: readonly Y.XmlElement[];
        readonly writing?: MergedCellWriting;
      };
      readonly cells: readonly RestoredCell[];
      readonly notice?: 'merge-changed';
    };

const spanOf = (attributes: Attributes, name: 'rowspan' | 'colspan'): number => {
  const value = attributes[name];
  return typeof value === 'number' && Number.isInteger(value) && value > 1 ? value : 1;
};

/**
 * How rejecting the merge on `cell` puts its cells back, reading the table as it stands: each cell's blocks by its
 * count, else every block in the first cell ("merge-changed"); none where the merged cell no longer spans the places
 * the cells stood in ("merge-stays"). Reads only.
 */
export function mergeRejectPlan(
  table: Y.XmlElement,
  cell: Y.XmlElement,
  mark: CellMergeMark,
): MergeRejectPlan {
  const rows = table.toArray().filter(isRow);
  const { cells: places } = placed(rows);
  const placeOf = new Map(places.map((place) => [place.cell, place]));
  const merged = placeOf.get(cell);
  const before = mark.before.cells;
  const height = Math.max(...before.map((c) => c.row + spanOf(c.attributes, 'rowspan')));
  const width = Math.max(...before.map((c) => c.column + spanOf(c.attributes, 'colspan')));
  if (!merged || merged.rows !== height || merged.columns !== width)
    return { kind: 'stays', notice: 'merge-stays' };
  const blocks = cell
    .toArray()
    .filter((node): node is Y.XmlElement => node instanceof Y.XmlElement);
  const changed = blocks.length !== before.reduce((sum, c) => sum + c.blocks, 0);
  let next = 0;
  const writingOf = (c: MergedCellBefore, index: number) => {
    if (changed) {
      const kept = index === 0 ? blocks : [];
      return { blocks: kept, ...(kept.length === 0 && c.writing ? { writing: c.writing } : {}) };
    }
    const taken = blocks.slice(next, next + c.blocks);
    next += c.blocks;
    return { blocks: taken, ...(c.writing ? { writing: c.writing } : {}) };
  };
  const first = writingOf(before[0]!, 0);
  const restored = before.slice(1).map((c, i): RestoredCell => {
    const row = rows[merged.row + c.row]!;
    const column = merged.column + c.column;
    const own = row.toArray();
    const after = own.findIndex((node) => {
      const place = node instanceof Y.XmlElement ? placeOf.get(node) : undefined;
      return place !== undefined && place.column >= column;
    });
    return {
      row,
      at: after < 0 ? own.length : after,
      column,
      header: c.header,
      attributes: c.attributes,
      ...writingOf(c, i + 1),
    };
  });
  return {
    kind: 'restore',
    merged: { attributes: before[0]!.attributes, ...first },
    cells: restored,
    ...(changed ? { notice: 'merge-changed' as const } : {}),
  };
}

/** A cell's merge mark, read whole; none for a cell without one or with one malformed. */
export const cellMergeOf = (cell: Y.XmlElement): CellMergeMark | undefined => {
  const value = cell.getAttribute(CELL_MERGE) as unknown;
  return isWellFormedCellMerge(value) ? value : undefined;
};

/** A cell's split mark, read whole; none for a cell without one or with one malformed. */
export const cellSplitOf = (cell: Y.XmlElement): CellSplitMark | undefined => {
  const value = cell.getAttribute(CELL_SPLIT) as unknown;
  return isWellFormedCellSplit(value) ? value : undefined;
};

/** The table's cells, row by row. */
export const cellsOf = (table: Y.XmlElement): Y.XmlElement[] =>
  table
    .toArray()
    .filter(isRow)
    .flatMap((row) => row.toArray().filter(isCell));

/** Gives an element exactly these attributes. */
export function setAttributes(element: Y.XmlElement, attributes: Attributes): void {
  for (const name of Object.keys(element.getAttributes())) element.removeAttribute(name);
  for (const [name, value] of Object.entries(attributes))
    if (value !== undefined && value !== null) element.setAttribute(name, value as string);
}

/**
 * Gives a cell back its own attributes as `before` holds them, dropping its merge or split; any other suggestion on it
 * stays.
 */
export function restoreOwnAttributes(cell: Y.XmlElement, before: Attributes): void {
  for (const name of [...CELL_OWN_ATTRIBUTES, CELL_MERGE, CELL_SPLIT])
    if (cell.getAttribute(name) !== undefined) cell.removeAttribute(name);
  for (const [name, value] of Object.entries(before))
    if (value !== undefined && value !== null) cell.setAttribute(name, value as string);
}

/** An empty paragraph-like element: a cell's writing put back, or an empty paragraph. */
function writingElement(writing: MergedCellWriting | undefined, paragraph: string): Y.XmlElement {
  const element = new Y.XmlElement(writing?.element ?? paragraph);
  if (writing) setAttributes(element, writing.attributes);
  return element;
}

/**
 * Rejects the merge on `cell` in the live state as its plan says: the cells put back with their blocks (copied, then
 * taken out of the merged cell) and attributes; or the merge stays, its mark dropped. In the caller's transaction.
 */
export function rejectMerge(
  table: Y.XmlElement,
  cell: Y.XmlElement,
  mark: CellMergeMark,
  paragraph: string,
): void {
  const plan = mergeRejectPlan(table, cell, mark);
  if (plan.kind === 'stays') {
    cell.removeAttribute(CELL_MERGE);
    return;
  }
  // From the last column back, so each row's indexes hold.
  for (const restored of [...plan.cells].sort((a, b) => b.column - a.column)) {
    const element = new Y.XmlElement(restored.header ? TABLE_HEADER : TABLE_CELL);
    setAttributes(element, restored.attributes);
    element.insert(
      0,
      restored.blocks.length > 0
        ? restored.blocks.map((block) => block.clone())
        : [writingElement(restored.writing, paragraph)],
    );
    restored.row.insert(restored.at, [element]);
  }
  const keep = plan.merged.blocks.length;
  if (cell.length > keep) cell.delete(keep, cell.length - keep);
  if (keep === 0) cell.insert(0, [writingElement(plan.merged.writing, paragraph)]);
  restoreOwnAttributes(cell, plan.merged.attributes);
}

/**
 * Settles the merges and splits on a table's cells that `settles` names: Accept drops their marks; Reject puts a
 * merge's cells back ({@link rejectMerge}) and gives a split cell its attributes back (its new cells, inserted, go as
 * any rejected insertion). A malformed mark is only dropped. In the caller's transaction, before the rows are settled.
 */
export function settleCellReshapes(
  table: Y.XmlElement,
  settles: (mark: unknown) => boolean,
  accept: boolean,
  paragraph: string,
): void {
  for (const cell of cellsOf(table)) {
    const merge = cell.getAttribute(CELL_MERGE) as unknown;
    if (settles(merge)) {
      if (!accept && isWellFormedCellMerge(merge)) rejectMerge(table, cell, merge, paragraph);
      else cell.removeAttribute(CELL_MERGE);
    }
    const split = cell.getAttribute(CELL_SPLIT) as unknown;
    if (settles(split)) {
      if (!accept && isWellFormedCellSplit(split))
        restoreOwnAttributes(cell, split.before.attributes);
      else cell.removeAttribute(CELL_SPLIT);
    }
  }
}

/** Whether a row is covered by a cell above it spanning down into it: emptied, it still holds the table's places. */
export function coveredFromAbove(row: Y.XmlElement): boolean {
  const table = row.parent;
  if (!(table instanceof Y.XmlElement)) return false;
  const rows = table.toArray().filter(isRow);
  const index = rows.indexOf(row);
  return placed(rows).cells.some((place) => place.row < index && place.row + place.rows > index);
}
