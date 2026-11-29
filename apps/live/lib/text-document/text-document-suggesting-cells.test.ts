// docs/specs/034-text-documents/review.md "Merging and splitting cells": while suggesting, Merge cells and Unmerge
// cells on anyone else's table run as in Editing and carry the suggestion: the merged cell every cell it replaced, the
// split cell its attributes before and its new cells an insertion; a cell or row already suggested is not yet. Rejected
// in the live state, the table reads as before, as the room's judge reads it.
import { describe, expect, it } from 'vitest';
import { EditorState, type Transaction } from 'prosemirror-state';
import type { Node as PmNode } from 'prosemirror-model';
import { CellSelection } from 'prosemirror-tables';
import { prosemirrorToYDoc, yXmlFragmentToProseMirrorRootNode } from 'y-prosemirror';
import { LiveSuggestions } from '@livedoc/text-documents';
import { textDocumentSchema as schema } from './text-document-schema';
import { suggestTransaction } from './text-document-suggesting';
import { withoutCopiedSuggestions } from './text-document-suggesting-dispatch';
import {
  ADA,
  BEN,
  as,
  blockOf,
  commanded,
  idOf,
  mark,
  p,
} from './text-document-suggesting.test-kit';
import { mergeTableCells, unmergeTableCell } from './text-document-table-edits';

type CellSpec = string | { text: string; attrs: Record<string, unknown> };

const cellOf = (spec: CellSpec) => {
  const { text, attrs } = typeof spec === 'string' ? { text: spec, attrs: {} } : spec;
  return schema.nodes.table_cell!.create({ colwidth: [100], ...attrs }, p(text));
};

/** A doc of a paragraph, a table of these rows, a paragraph; the table's and its rows' attributes laid over. */
function docOf(rows: CellSpec[][], rowAttrs: Record<string, unknown>[] = [], tableAttrs = {}) {
  const table = schema.nodes.table!.create(
    tableAttrs,
    rows.map((cells, r) => schema.nodes.table_row!.create(rowAttrs[r] ?? null, cells.map(cellOf))),
  );
  return schema.nodes.doc!.create(null, [p('a'), table, p('b')]);
}

/** Every cell's position in the doc, row by row. */
function cellPositions(doc: PmNode): number[] {
  const out: number[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name === 'table_cell' || node.type.name === 'table_header') out.push(pos);
    return true;
  });
  return out;
}

/** The state with the cells from the `from`th to the `to`th selected. */
function selecting(doc: PmNode, from: number, to = from): EditorState {
  const cells = cellPositions(doc);
  const state = EditorState.create({ doc });
  return state.apply(
    state.tr.setSelection(CellSelection.create(state.doc, cells[from]!, cells[to])),
  );
}

const cellsOf = (state: EditorState): PmNode[] => {
  const out: PmNode[] = [];
  blockOf(state, 'table')!.descendants((node) => {
    if (node.type.name === 'table_cell') out.push(node);
    return node.type.name !== 'table_cell';
  });
  return out;
};

function suggested(state: EditorState, tr: Transaction, who = as(ADA)) {
  const result = suggestTransaction(state, tr, who);
  if ('refused' in result) throw new Error(result.refused);
  return { next: state.apply(result.tr), made: result.made };
}

describe('a merge while suggesting', () => {
  it('merges as Editing does, the merged cell carrying every cell it replaced', () => {
    const state = selecting(
      docOf([
        ['x', 'y'],
        ['z', ''],
      ]),
      0,
      3,
    );
    const { next, made } = suggested(state, commanded(state, mergeTableCells));
    expect(made).toEqual(['s1']);
    const [merged] = cellsOf(next);
    expect(merged!.textContent).toBe('xyz');
    expect([merged!.attrs.rowspan, merged!.attrs.colspan]).toEqual([2, 2]);
    expect(merged!.attrs.cellMerge).toEqual({
      ...mark('s1', ADA, 100),
      before: {
        cells: [
          {
            row: 0,
            column: 0,
            header: false,
            attributes: { colspan: 1, rowspan: 1, colwidth: [100] },
            blocks: 1,
          },
          {
            row: 0,
            column: 1,
            header: false,
            attributes: { colspan: 1, rowspan: 1, colwidth: [100] },
            blocks: 1,
          },
          {
            row: 1,
            column: 0,
            header: false,
            attributes: { colspan: 1, rowspan: 1, colwidth: [100] },
            blocks: 1,
          },
          {
            row: 1,
            column: 1,
            header: false,
            attributes: { colspan: 1, rowspan: 1, colwidth: [100] },
            blocks: 0,
            writing: { element: 'paragraph', attributes: {} },
          },
        ],
      },
    });
  });

  it('keeps an empty first cell’s writing when the rest is gathered into it, and its own when nothing is', () => {
    const gathered = selecting(docOf([['', 'y']]), 0, 1);
    const { next } = suggested(gathered, commanded(gathered, mergeTableCells));
    const before = (
      cellsOf(next)[0]!.attrs.cellMerge as { before: { cells: { blocks: number }[] } }
    ).before.cells;
    expect(before.map((c) => c.blocks)).toEqual([0, 1]);
    const empty = selecting(docOf([['', '']]), 0, 1);
    const { next: emptied } = suggested(empty, commanded(empty, mergeTableCells));
    const kept = (
      cellsOf(emptied)[0]!.attrs.cellMerge as { before: { cells: { blocks: number }[] } }
    ).before.cells;
    expect(kept.map((c) => c.blocks)).toEqual([1, 0]);
  });

  it('is not yet where a cell or a row among them is suggested, or a cell carries a merge or split', () => {
    const cases = [
      docOf([[{ text: 'x', attrs: { deletion: mark('d', BEN) } }, 'y']]),
      docOf([['x', 'y']], [{ insertion: mark('r', BEN) }]),
      docOf([
        [
          { text: 'x', attrs: { cellSplit: { ...mark('s', BEN), before: { attributes: {} } } } },
          'y',
        ],
      ]),
    ];
    for (const doc of cases) {
      const state = selecting(doc, 0, 1);
      expect(suggestTransaction(state, commanded(state, mergeTableCells), as(ADA))).toEqual({
        refused: 'structure',
      });
    }
  });

  it('merges plainly in one’s own suggested table', () => {
    const state = selecting(docOf([['x', 'y']], [], { insertion: mark('t0') }), 0, 1);
    const { next } = suggested(state, commanded(state, mergeTableCells));
    expect(cellsOf(next)[0]!.attrs.cellMerge).toBeNull();
  });
});

describe('a split while suggesting', () => {
  const merged = () =>
    docOf([[{ text: 'w', attrs: { rowspan: 2, colspan: 2, colwidth: [100, 100] } }], []]);

  it('splits as Editing does, the cell carrying the split, each new cell an insertion of it', () => {
    const state = selecting(merged(), 0);
    const { next, made } = suggested(state, commanded(state, unmergeTableCell));
    expect(made).toEqual(['s1']);
    const cells = cellsOf(next);
    expect(cells.map((c) => [c.textContent, idOf(c.attrs.insertion) ?? null])).toEqual([
      ['w', null],
      ['', 's1'],
      ['', 's1'],
      ['', 's1'],
    ]);
    expect(cells[0]!.attrs.cellSplit).toEqual({
      ...mark('s1', ADA, 100),
      before: { attributes: { rowspan: 2, colspan: 2, colwidth: [100, 100] } },
    });
  });

  it('is not yet for a cell carrying a merge, or in a row that is suggested', () => {
    for (const doc of [
      docOf([
        [
          {
            text: 'w',
            attrs: {
              colspan: 2,
              colwidth: [100, 100],
              cellMerge: { ...mark('m', BEN), before: { cells: [] } },
            },
          },
        ],
      ]),
      docOf(
        [[{ text: 'w', attrs: { colspan: 2, colwidth: [100, 100] } }]],
        [{ deletion: mark('r', BEN) }],
      ),
    ]) {
      const state = selecting(doc, 0);
      expect(suggestTransaction(state, commanded(state, unmergeTableCell), as(ADA))).toEqual({
        refused: 'structure',
      });
    }
  });

  it('leaves a pending merge off the cells an Editing split puts in', () => {
    const pending = { ...mark('m', BEN), before: { cells: [] } };
    const state = selecting(
      docOf([[{ text: 'w', attrs: { colspan: 2, colwidth: [100, 100], cellMerge: pending } }]]),
      0,
    );
    const next = state.apply(withoutCopiedSuggestions(commanded(state, unmergeTableCell)));
    expect(cellsOf(next).map((c) => idOf(c.attrs.cellMerge) ?? null)).toEqual(['m', null]);
  });
});

describe('a suggested merge and split in the live state', () => {
  const live = (doc: PmNode) => prosemirrorToYDoc(doc, 'body');
  const reading = (doc: PmNode, key: string) =>
    LiveSuggestions.ownRejected(live(doc).getXmlFragment('body'), key);

  it('reads as the table before it, rejected; Reject puts the table back', () => {
    const before = docOf([
      ['x', 'y', 'q'],
      ['z', '', 'r'],
    ]);
    const state = selecting(before, 0, 4);
    const { next } = suggested(state, commanded(state, mergeTableCells));
    expect(reading(next.doc, ADA.key)).toBe(reading(before, ADA.key));
    const ydoc = live(next.doc);
    expect(LiveSuggestions.reject(ydoc, 's1', null)).toBe(true);
    const back = yXmlFragmentToProseMirrorRootNode(ydoc.getXmlFragment('body'), schema);
    expect(back.toJSON()).toEqual(before.toJSON());
  });

  it('reads a split as the cell before it, rejected; Reject puts the cell back', () => {
    const before = docOf([
      [{ text: 'w', attrs: { rowspan: 2, colspan: 2, colwidth: [100, 100] } }, 'x'],
      ['y'],
    ]);
    const state = selecting(before, 0);
    const { next } = suggested(state, commanded(state, unmergeTableCell));
    expect(reading(next.doc, ADA.key)).toBe(reading(before, ADA.key));
    const ydoc = live(next.doc);
    LiveSuggestions.reject(ydoc, 's1', null);
    const back = yXmlFragmentToProseMirrorRootNode(ydoc.getXmlFragment('body'), schema);
    expect(back.toJSON()).toEqual(before.toJSON());
  });
});
