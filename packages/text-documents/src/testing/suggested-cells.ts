// Tables in the live state with merges and splits suggested as a person's editor makes them (docs/specs/034-text-documents/
// review.md "Merging and splitting cells"), for tests.
import * as Y from 'yjs';
import type { MergedCellBefore } from '../live/live-cell-reshapes';
import { CELL_MERGE, CELL_SPLIT, INSERTION_MARK } from '../live/live-names';

export const ADA = { key: 'k-ada', name: 'Ada', colour: '#0284c7' };
export const BEN = { key: 'k-ben', name: 'Ben', colour: '#16a34a' };
export const mark = (id: string, author = ADA) => ({ id, at: 10, author });

export type CellSpec = {
  texts: string[];
  rs?: number;
  cs?: number;
  header?: boolean;
  one?: boolean;
};

export const set = (element: Y.XmlElement, name: string, value: unknown) =>
  element.setAttribute(name, value as string);

export function paragraphOf(text: string): Y.XmlElement {
  const paragraph = new Y.XmlElement('paragraph');
  if (text) paragraph.insert(0, [new Y.XmlText(text)]);
  return paragraph;
}

/** A cell: its paragraphs, spans; `one` writes spans of one as an editor does. */
export function cellElement(spec: CellSpec): Y.XmlElement {
  const cell = new Y.XmlElement(spec.header ? 'table_header' : 'table_cell');
  if (spec.rs || spec.one) set(cell, 'rowspan', spec.rs ?? 1);
  if (spec.cs || spec.one) set(cell, 'colspan', spec.cs ?? 1);
  cell.insert(0, spec.texts.map(paragraphOf));
  return cell;
}

export const c = (...texts: string[]): CellSpec => ({ texts });

export function tableDoc(rows: CellSpec[][]) {
  const doc = new Y.Doc({ gc: false });
  const body = doc.getXmlFragment('body');
  const table = new Y.XmlElement('table');
  table.insert(
    0,
    rows.map((cells) => {
      const row = new Y.XmlElement('table_row');
      row.insert(0, cells.map(cellElement));
      return row;
    }),
  );
  body.insert(0, [table]);
  return { doc, body, table };
}

export const rowsOf = (table: Y.XmlElement) => table.toArray() as Y.XmlElement[];
export const cellAt = (table: Y.XmlElement, row: number, index: number) =>
  rowsOf(table)[row]!.get(index) as Y.XmlElement;

export const textOf = (block: Y.XmlElement): string =>
  block
    .toArray()
    .map((n) => (n instanceof Y.XmlText ? String(n) : ''))
    .join('');

/** The table as rows of cells, each `texts|texts rs×cs`, `*` where it carries a suggestion. */
export function gridOf(table: Y.XmlElement): string[][] {
  return rowsOf(table).map((row) =>
    row.toArray().map((node) => {
      const cell = node as Y.XmlElement;
      const texts = (cell.toArray() as Y.XmlElement[]).map(textOf).join('|');
      const rs = (cell.getAttribute('rowspan') as unknown as number | undefined) ?? 1;
      const cs = (cell.getAttribute('colspan') as unknown as number | undefined) ?? 1;
      const marked = [INSERTION_MARK, CELL_MERGE, CELL_SPLIT].some(
        (name) => cell.getAttribute(name) !== undefined,
      );
      return `${texts}${rs > 1 || cs > 1 ? ` ${rs}×${cs}` : ''}${marked ? '*' : ''}`;
    }),
  );
}

export const ownAttributes = (cell: Y.XmlElement): Record<string, unknown> => {
  const out: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(cell.getAttributes()))
    if (['colspan', 'rowspan', 'colwidth', 'props', 'kept', 'tag'].includes(name))
      out[name] = value;
  return out;
};

/**
 * Merges the cells of rows `top..bottom-1`, columns `left..right-1` (a table without spans) as the editor does,
 * suggested: every cell's writing into the first, an empty one's left out, the first's spans grown, the merge's mark
 * on it with every cell before.
 */
export function suggestMerge(
  table: Y.XmlElement,
  rect: { top: number; left: number; bottom: number; right: number },
  id = 'm1',
  author = ADA,
): void {
  const before: MergedCellBefore[] = [];
  const moved: Y.XmlElement[] = [];
  const first = cellAt(table, rect.top, rect.left);
  const empty = (cell: Y.XmlElement) =>
    cell.length === 1 && textOf(cell.get(0) as Y.XmlElement) === '';
  const others = (r: number, col: number) => !(r === rect.top && col === rect.left);
  for (let r = rect.top; r < rect.bottom; r += 1)
    for (let col = rect.left; col < rect.right; col += 1) {
      const cell = cellAt(table, r, col);
      const blocks = cell.toArray() as Y.XmlElement[];
      const header = cell.nodeName === 'table_header';
      if (others(r, col) && empty(cell)) {
        const paragraph = blocks[0]!;
        before.push({
          row: r - rect.top,
          column: col - rect.left,
          header,
          attributes: ownAttributes(cell),
          blocks: 0,
          writing: { element: paragraph.nodeName, attributes: paragraph.getAttributes() },
        });
      } else {
        before.push({
          row: r - rect.top,
          column: col - rect.left,
          header,
          attributes: ownAttributes(cell),
          blocks: blocks.length,
        });
        if (others(r, col)) moved.push(...blocks);
      }
    }
  const copies = moved.map((block) => block.clone());
  if (copies.length > 0 && empty(first)) {
    first.delete(0, first.length);
    before[0] = { ...before[0]!, blocks: 0, writing: { element: 'paragraph', attributes: {} } };
  }
  first.push(copies);
  for (let r = rect.bottom - 1; r >= rect.top; r -= 1)
    for (let col = rect.right - 1; col >= rect.left; col -= 1)
      if (others(r, col)) rowsOf(table)[r]!.delete(r === rect.top ? col : col, 1);
  set(first, 'rowspan', rect.bottom - rect.top);
  set(first, 'colspan', rect.right - rect.left);
  set(first, CELL_MERGE, { ...mark(id, author), before: { cells: before } });
}

/** Splits the merged cell at (row, index) as the editor does, suggested: new cells inserted, its spans to one. */
export function suggestSplit(
  table: Y.XmlElement,
  row: number,
  index: number,
  id = 's1',
  author = ADA,
) {
  const cell = cellAt(table, row, index);
  const rs = (cell.getAttribute('rowspan') as unknown as number | undefined) ?? 1;
  const cs = (cell.getAttribute('colspan') as unknown as number | undefined) ?? 1;
  set(cell, CELL_SPLIT, { ...mark(id, author), before: { attributes: ownAttributes(cell) } });
  cell.removeAttribute('rowspan');
  cell.removeAttribute('colspan');
  for (let r = 0; r < rs; r += 1) {
    const fresh = Array.from({ length: r === 0 ? cs - 1 : cs }, () => {
      const made = cellElement(c(''));
      set(made, INSERTION_MARK, mark(id, author));
      return made;
    });
    rowsOf(table)[row + r]!.insert(r === 0 ? index + 1 : index, fresh);
  }
}
