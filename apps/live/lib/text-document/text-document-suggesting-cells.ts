// Merging and splitting anyone else's table's cells while suggesting (docs/specs/034-text-documents/review.md "Merging
// and splitting cells"): the table's own merge or split runs as in Editing, and the transaction carries the suggestion.
// A merge marks the merged cell with every cell it replaced (`cellMerge`), in the order merging reads them; a split
// marks the cell with its attributes before (`cellSplit`) and each new cell with an insertion of the split. Cells or
// rows already suggested are not yet.
import type { Node as PmNode } from 'prosemirror-model';
import type { EditorState, Transaction } from 'prosemirror-state';
import { CellSelection, cellAround, selectedRect, TableMap } from 'prosemirror-tables';
import {
  CELL_MERGE,
  CELL_OWN_ATTRIBUTES,
  CELL_SPLIT,
  DELETION_MARK,
  INSERTION_MARK,
  type MergedCellBefore,
  type SuggestionMark,
} from '@livedoc/text-documents';
import type { Suggester, SuggestingResult } from './text-document-suggesting';
import type { CellReshape } from './text-document-table-edits';

const REFUSED: SuggestingResult = { refused: 'structure' };

type Attrs = Record<string, unknown>;

const defined = (attrs: Attrs): Attrs =>
  Object.fromEntries(
    Object.entries(attrs).filter(([, value]) => value !== null && value !== undefined),
  );

/** A cell's own attributes, as the live state holds them: its spans, widths, formatting, what its file kept. */
const ownAttributes = (cell: PmNode): Attrs =>
  defined(
    Object.fromEntries(CELL_OWN_ATTRIBUTES.map((name) => [name, cell.attrs[name] as unknown])),
  );

/** Whether a row or cell carries a suggestion of its own: an insertion, a deletion, a merge or a split. */
const suggested = (node: PmNode): boolean =>
  [INSERTION_MARK, DELETION_MARK, CELL_MERGE, CELL_SPLIT].some(
    (name) => node.attrs[name] !== null && node.attrs[name] !== undefined,
  );

/** A cell merging leaves out: one empty paragraph (prosemirror-tables' `isEmpty`). */
const isEmptyCell = (cell: PmNode): boolean =>
  cell.childCount === 1 && cell.firstChild!.isTextblock && cell.firstChild!.childCount === 0;

/** Whether any of the rows `[top, bottom)` of a table carries a suggestion. */
const rowsSuggested = (table: PmNode, top: number, bottom: number): boolean => {
  for (let row = top; row < bottom; row++) if (suggested(table.child(row))) return true;
  return false;
};

const markOf = (who: Suggester): SuggestionMark => ({
  id: who.newId(),
  at: who.now,
  author: { key: who.key, name: who.name, colour: who.colour },
});

/**
 * The cells a merge of the selection replaces, as it reads them (by row, then column, each once), with where each stood
 * from the merged cell, its attributes and how many of the merged cell's blocks are its writing; none when a cell or
 * row among them is already suggested.
 */
export function mergedCellsBefore(
  state: EditorState,
): { cells: MergedCellBefore[]; mergedPos: number } | null {
  const { map, table, tableStart, top, left, bottom, right } = selectedRect(state);
  if (rowsSuggested(table, top, bottom)) return null;
  const seen = new Set<number>();
  const found: { cell: PmNode; pos: number; row: number; column: number }[] = [];
  for (let row = top; row < bottom; row++)
    for (let column = left; column < right; column++) {
      const pos = map.map[row * map.width + column]!;
      if (seen.has(pos)) continue;
      seen.add(pos);
      const cell = table.nodeAt(pos)!;
      if (suggested(cell)) return null;
      const place = map.findCell(pos);
      found.push({ cell, pos, row: place.top - top, column: place.left - left });
    }
  // The first cell's writing is replaced by the rest's when it is empty and any of the rest is not.
  const gathers = found.slice(1).some(({ cell }) => !isEmptyCell(cell));
  const cells = found.map(({ cell, row, column }, index): MergedCellBefore => {
    const place = {
      row,
      column,
      header: cell.type.name === 'table_header',
      attributes: ownAttributes(cell),
    };
    if (!isEmptyCell(cell) || (index === 0 && !gathers))
      return { ...place, blocks: cell.childCount };
    const paragraph = cell.firstChild!;
    return {
      ...place,
      blocks: 0,
      writing: { element: paragraph.type.name, attributes: defined(paragraph.attrs) },
    };
  });
  return { cells, mergedPos: tableStart + found[0]!.pos };
}

/** The merge `tr` made of the selection in `state`, suggested: the merged cell carrying the merge's mark. */
function suggestMerge(state: EditorState, tr: Transaction, who: Suggester): SuggestingResult {
  const before = mergedCellsBefore(state);
  if (!before) return REFUSED;
  const mark = markOf(who);
  const at = tr.mapping.map(before.mergedPos, -1);
  const merged = tr.doc.nodeAt(at)!;
  tr.setNodeMarkup(at, undefined, {
    ...merged.attrs,
    [CELL_MERGE]: { ...mark, before: { cells: before.cells } },
  });
  return { tr, made: [mark.id] };
}

/** The split `tr` made of the caret's cell in `state`, suggested: the cell carrying the split, each new cell inserted. */
function suggestSplit(state: EditorState, tr: Transaction, who: Suggester): SuggestingResult {
  const selection = state.selection;
  const $cell =
    selection instanceof CellSelection ? selection.$anchorCell : cellAround(selection.$from);
  const cell = $cell?.nodeAfter;
  if (!$cell || !cell) return REFUSED;
  const table = $cell.node(-1);
  const tableStart = $cell.start(-1);
  const place = TableMap.get(table).findCell($cell.pos - tableStart);
  if (suggested(cell) || rowsSuggested(table, place.top, place.bottom)) return REFUSED;
  const mark = markOf(who);
  const split = tr.doc.nodeAt(tableStart - 1)!;
  const map = TableMap.get(split);
  for (let row = place.top; row < place.bottom; row++)
    for (let column = place.left; column < place.right; column++) {
      const pos = tableStart + map.map[row * map.width + column]!;
      const node = tr.doc.nodeAt(pos)!;
      const first = row === place.top && column === place.left;
      tr.setNodeMarkup(pos, undefined, {
        ...node.attrs,
        ...(first
          ? { [CELL_SPLIT]: { ...mark, before: { attributes: ownAttributes(cell) } } }
          : { [INSERTION_MARK]: mark }),
      });
    }
  return { tr, made: [mark.id] };
}

/** A merge or split of anyone else's table's cells, suggested by `who`; refused where a part is already suggested. */
export function suggestCellReshape(
  state: EditorState,
  tr: Transaction,
  who: Suggester,
  reshape: CellReshape,
): SuggestingResult {
  return reshape === 'merge' ? suggestMerge(state, tr, who) : suggestSplit(state, tr, who);
}
