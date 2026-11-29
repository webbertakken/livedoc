// docs/specs/034-text-documents/review.md "Merging and splitting cells": a suggested merge keeps every cell it replaced
// on the merged cell; Accept drops the marks; Reject puts the cells back by their block counts (a changed count named,
// the writing in the first cell; a table changed around it named, the merge staying); a split's new cells are inserted
// and Reject takes them away, the cell's attributes back. The room's judge reads a person's own merge and split
// rejected as the writing before them.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
  ADA,
  BEN,
  c,
  cellAt,
  gridOf,
  mark,
  paragraphOf,
  set,
  suggestMerge,
  suggestSplit,
  tableDoc,
} from '../testing/suggested-cells';
import {
  CELL_MERGE_CELLS_MAX,
  isSplitNewCell,
  isWellFormedCellMerge,
  isWellFormedCellSplit,
  type MergedCellBefore,
} from './live-cell-reshapes';
import { CELL_MERGE, CELL_SPLIT } from './live-names';
import { INSERTION_MARK, LiveSuggestions } from './live-suggestions';

const reject = (doc: Y.Doc, id: string) => LiveSuggestions.reject(doc, id, null);
const accept = (doc: Y.Doc, id: string) => LiveSuggestions.accept(doc, id, null);

describe('a suggested merge', () => {
  it('reads as one suggestion with a merge part on the merged cell', () => {
    const { doc, table } = tableDoc([
      [c('a'), c('b')],
      [c('c'), c('d')],
    ]);
    suggestMerge(table, { top: 0, left: 0, bottom: 2, right: 2 });
    expect(LiveSuggestions.read(doc).map((s) => [s.id, s.parts])).toEqual([
      ['m1', [{ kind: 'cell-merge', text: 'table_cell', element: 'table_cell' }]],
    ]);
  });

  it('stays merged, plain, on Accept', () => {
    const { doc, table } = tableDoc([
      [c('a'), c('b')],
      [c('c'), c('d')],
    ]);
    suggestMerge(table, { top: 0, left: 0, bottom: 2, right: 2 });
    expect(accept(doc, 'm1')).toBe(true);
    expect(gridOf(table)).toEqual([['a|b|c|d 2×2'], []]);
    expect(LiveSuggestions.count(doc)).toBe(0);
  });

  it('puts every cell back with its writing and attributes on Reject', () => {
    const { doc, table } = tableDoc([
      [c('a'), c('b', 'b2'), c('x')],
      [c('c'), c('d'), c('y')],
    ]);
    set(cellAt(table, 1, 1), 'props', { background: '#ff0000' });
    suggestMerge(table, { top: 0, left: 0, bottom: 2, right: 2 });
    expect(gridOf(table)).toEqual([['a|b|b2|c|d 2×2*', 'x'], ['y']]);
    expect(LiveSuggestions.rejectNotices(doc)).toEqual([]);
    expect(reject(doc, 'm1')).toBe(true);
    expect(gridOf(table)).toEqual([
      ['a', 'b|b2', 'x'],
      ['c', 'd', 'y'],
    ]);
    expect(cellAt(table, 1, 1).getAttribute('props')).toEqual({ background: '#ff0000' });
  });

  it('gives a cell left out as empty its own writing back, and an empty first cell its own', () => {
    const { doc, table } = tableDoc([[c(''), c('b'), c('')]]);
    const empty = cellAt(table, 0, 2).get(0) as Y.XmlElement;
    set(empty, 'style', 'Heading1');
    suggestMerge(table, { top: 0, left: 0, bottom: 1, right: 3 });
    expect(gridOf(table)).toEqual([['b 1×3*']]);
    reject(doc, 'm1');
    expect(gridOf(table)).toEqual([['', 'b', '']]);
    expect((cellAt(table, 0, 2).get(0) as Y.XmlElement).getAttribute('style')).toBe('Heading1');
  });

  it('keeps writing changed inside the merged cell since, by its block counts', () => {
    const { doc, table } = tableDoc([[c('a'), c('b')]]);
    suggestMerge(table, { top: 0, left: 0, bottom: 1, right: 2 });
    // Ben types into what was the second cell's paragraph, after the merge.
    ((cellAt(table, 0, 0).get(1) as Y.XmlElement).get(0) as Y.XmlText).insert(1, ' by Ben');
    reject(doc, 'm1');
    expect(gridOf(table)).toEqual([['a', 'b by Ben']]);
  });

  it('puts every block in the first cell, named, when the merged cell holds another number of them', () => {
    const { doc, table } = tableDoc([
      [c('a'), c('b')],
      [c('c'), c('d')],
    ]);
    suggestMerge(table, { top: 0, left: 0, bottom: 2, right: 2 });
    cellAt(table, 0, 0).push([paragraphOf('new')]);
    expect(LiveSuggestions.rejectNotices(doc)).toEqual(['merge-changed']);
    reject(doc, 'm1');
    expect(gridOf(table)).toEqual([
      ['a|b|c|d|new', ''],
      ['', ''],
    ]);
  });

  it('stays merged, named, when a row through it was taken away', () => {
    const { doc, table } = tableDoc([
      [c('a'), c('b')],
      [c('c'), c('d')],
      [c('e'), c('f')],
    ]);
    suggestMerge(table, { top: 0, left: 0, bottom: 3, right: 1 });
    table.delete(1, 1);
    set(cellAt(table, 0, 0), 'rowspan', 2);
    expect(LiveSuggestions.rejectNotices(doc, new Set(['m1']))).toEqual(['merge-stays']);
    expect(LiveSuggestions.rejectNotices(doc, new Set(['other']))).toEqual([]);
    reject(doc, 'm1');
    expect(gridOf(table)).toEqual([['a|c|e 2×1', 'b'], ['f']]);
  });

  it('keeps a row a merge emptied while it is merged, and puts its cells back into it', () => {
    const { doc, table } = tableDoc([[c('a')], [c('b')]]);
    suggestMerge(table, { top: 0, left: 0, bottom: 2, right: 1 });
    // Another suggestion settled meanwhile walks the table: the emptied row stays, the merged cell spans it.
    const paragraph = paragraphOf('p');
    set(paragraph, INSERTION_MARK, mark('p1', BEN));
    doc.getXmlFragment('body').push([paragraph]);
    accept(doc, 'p1');
    expect(gridOf(table)).toEqual([['a|b 2×1*'], []]);
    reject(doc, 'm1');
    expect(gridOf(table)).toEqual([['a'], ['b']]);
  });

  it('keeps a row a merge emptied on Accept', () => {
    const { doc, table } = tableDoc([[c('a')], [c('b')]]);
    suggestMerge(table, { top: 0, left: 0, bottom: 2, right: 1 });
    accept(doc, 'm1');
    expect(gridOf(table)).toEqual([['a|b 2×1'], []]);
  });

  it('puts header cells back as header cells, in their columns between the cells that stayed', () => {
    const { doc, table } = tableDoc([
      [c('x'), { texts: ['a'], header: true }, { texts: ['b'], header: true }, c('y')],
      [c('p'), c('c'), c('d'), c('q')],
    ]);
    suggestMerge(table, { top: 0, left: 1, bottom: 2, right: 3 });
    reject(doc, 'm1');
    expect(gridOf(table)).toEqual([
      ['x', 'a', 'b', 'y'],
      ['p', 'c', 'd', 'q'],
    ]);
    expect(cellAt(table, 0, 2).nodeName).toBe('table_header');
    expect(cellAt(table, 1, 2).nodeName).toBe('table_cell');
  });

  it('is undone as one change', () => {
    const { doc, table } = tableDoc([[c('a'), c('b')]]);
    suggestMerge(table, { top: 0, left: 0, bottom: 1, right: 2 });
    const undo = new Y.UndoManager(doc.getXmlFragment('body'), { trackedOrigins: new Set(['me']) });
    LiveSuggestions.reject(doc, 'm1', 'me');
    expect(gridOf(table)).toEqual([['a', 'b']]);
    undo.undo();
    expect(gridOf(table)).toEqual([['a|b 1×2*']]);
  });

  it('only drops a malformed merge mark on Reject', () => {
    const { doc, table } = tableDoc([[c('a|b')]]);
    set(cellAt(table, 0, 0), CELL_MERGE, { ...mark('m1'), before: { cells: 'no' } });
    reject(doc, 'm1');
    expect(gridOf(table)).toEqual([['a|b']]);
  });
});

describe('a suggested split', () => {
  it('reads as one suggestion: the split part, its new cells part of it', () => {
    const { doc, table } = tableDoc([[{ texts: ['a'], rs: 2, cs: 2 }], []]);
    suggestSplit(table, 0, 0);
    expect(gridOf(table)).toEqual([
      ['a*', '*'],
      ['*', '*'],
    ]);
    expect(LiveSuggestions.read(doc).map((s) => [s.id, s.parts])).toEqual([
      ['s1', [{ kind: 'cell-split', text: 'table_cell', element: 'table_cell' }]],
    ]);
    expect(isSplitNewCell(cellAt(table, 0, 1))).toBe(true);
    expect(isSplitNewCell(cellAt(table, 0, 0))).toBe(false);
  });

  it('stays split, plain, on Accept, the table no wider', () => {
    const { doc, table } = tableDoc([[{ texts: ['a'], cs: 2 }]]);
    suggestSplit(table, 0, 0);
    for (const index of [0, 1]) set(cellAt(table, 0, index), 'colwidth', [200]);
    LiveSuggestions.accept(doc, 's1', null, { width: 100 });
    expect(gridOf(table)).toEqual([['a', '']]);
    expect([0, 1].map((index) => cellAt(table, 0, index).getAttribute('colwidth'))).toEqual([
      [200],
      [200],
    ]);
  });

  it('takes the new cells away and gives the cell its spans back on Reject, the rows it spans kept', () => {
    const { doc, table } = tableDoc([
      [{ texts: ['a'], rs: 2, cs: 2 }, c('x')],
      [c('y')],
      [{ texts: ['w'], cs: 2 }, c('z')],
    ]);
    suggestSplit(table, 0, 0);
    expect(gridOf(table)).toEqual([
      ['a*', '*', 'x'],
      ['*', '*', 'y'],
      ['w 1×2', 'z'],
    ]);
    reject(doc, 's1');
    expect(gridOf(table)).toEqual([['a 2×2', 'x'], ['y'], ['w 1×2', 'z']]);
  });

  it('keeps a row only a split filled on Reject', () => {
    const { doc, table } = tableDoc([[{ texts: ['a'], rs: 2 }], []]);
    suggestSplit(table, 0, 0);
    expect(gridOf(table)).toEqual([['a*'], ['*']]);
    reject(doc, 's1');
    expect(gridOf(table)).toEqual([['a 2×1'], []]);
  });
});

describe('the marks as a person’s editor writes them', () => {
  const cell = (over: Partial<MergedCellBefore> = {}): MergedCellBefore => ({
    row: 0,
    column: 1,
    header: false,
    attributes: {},
    blocks: 1,
    ...over,
  });
  const merge = (cells: unknown[]): unknown => ({ ...mark('m'), before: { cells } });

  it('reads a merge whose first cell is the merged one and each place once', () => {
    expect(isWellFormedCellMerge(merge([cell({ column: 0 }), cell()]))).toBe(true);
    expect(isWellFormedCellMerge(merge([cell(), cell({ column: 0 })]))).toBe(false);
    expect(isWellFormedCellMerge(merge([cell({ column: 0 }), cell({ column: 0 })]))).toBe(false);
    expect(isWellFormedCellMerge(merge([cell({ column: 0 })]))).toBe(false);
    expect(isWellFormedCellMerge({ ...mark('m') })).toBe(false);
    expect(isWellFormedCellMerge({ ...mark('m'), before: { cells: 'x' } })).toBe(false);
    expect(isWellFormedCellMerge({ id: 'm' })).toBe(false);
    expect(CELL_MERGE_CELLS_MAX).toBe(63000);
  });

  it('refuses a cell before with a suggestion of its own, a bad place, or writing that does not match its count', () => {
    const first = cell({ column: 0 });
    for (const bad of [
      cell({ attributes: { insertion: mark('x') } }),
      cell({ row: -1 }),
      cell({ column: 63 }),
      cell({ blocks: 1.5 }),
      cell({ blocks: 0 }),
      cell({ writing: { element: 'paragraph', attributes: {} } }),
      cell({ blocks: 0, writing: { element: 3, attributes: {} } as never }),
      { ...cell(), header: 'no' },
      'cell',
    ])
      expect(isWellFormedCellMerge(merge([first, bad]))).toBe(false);
    expect(
      isWellFormedCellMerge(
        merge([first, cell({ blocks: 0, writing: { element: 'paragraph', attributes: {} } })]),
      ),
    ).toBe(true);
  });

  it('reads a split with its own attributes before', () => {
    expect(isWellFormedCellSplit({ ...mark('s'), before: { attributes: { colspan: 2 } } })).toBe(
      true,
    );
    expect(isWellFormedCellSplit({ ...mark('s'), before: { attributes: { cellMerge: 1 } } })).toBe(
      false,
    );
    expect(isWellFormedCellSplit({ ...mark('s'), before: 'x' })).toBe(false);
    expect(isWellFormedCellSplit({ id: 's' })).toBe(false);
  });
});

describe('the room’s judge reading', () => {
  const reading = (doc: Y.Doc, key: string) =>
    LiveSuggestions.ownRejected(doc.getXmlFragment('body'), key);

  it('reads a person’s own merge rejected as the table before it, spans of one as none', () => {
    const { doc, table } = tableDoc([
      [{ texts: ['a'], one: true }, { texts: [''], one: true }, c('x')],
      [c('c'), { texts: ['d', 'd2'], one: true }, c('y')],
    ]);
    const before = reading(doc, ADA.key);
    suggestMerge(table, { top: 0, left: 0, bottom: 2, right: 2 });
    expect(LiveSuggestions.ownMarksWellFormed(doc.getXmlFragment('body'), ADA.key)).toBe(true);
    expect(reading(doc, ADA.key)).toBe(before);
    expect(reading(doc, BEN.key)).not.toBe(before);
  });

  it('reads a person’s own split rejected as the cell before it', () => {
    const { doc, table } = tableDoc([[{ texts: ['a'], rs: 2, cs: 2 }, c('x')], [c('y')]]);
    const before = reading(doc, ADA.key);
    suggestSplit(table, 0, 0);
    expect(reading(doc, ADA.key)).toBe(before);
    expect(reading(doc, BEN.key)).not.toBe(before);
  });

  it('does not read a split’s new cells as a column taken away from a merged cell', () => {
    const { doc, table } = tableDoc([
      [{ texts: ['a'], rs: 2, cs: 2 }],
      [],
      [{ texts: ['w'], cs: 2 }],
    ]);
    const before = reading(doc, ADA.key);
    suggestSplit(table, 0, 0);
    expect(reading(doc, ADA.key)).toBe(before);
  });

  it('reads a merge that changed more than it says as changed', () => {
    const { doc, table } = tableDoc([[c('a'), c('b')]]);
    const before = reading(doc, ADA.key);
    suggestMerge(table, { top: 0, left: 0, bottom: 1, right: 2 });
    ((cellAt(table, 0, 0).get(1) as Y.XmlElement).get(0) as Y.XmlText).insert(0, 'sneaky ');
    expect(reading(doc, ADA.key)).not.toBe(before);
  });

  it('refuses a person’s malformed merge or split', () => {
    const { doc, table } = tableDoc([[c('a')]]);
    set(cellAt(table, 0, 0), CELL_MERGE, { ...mark('m'), before: { cells: [] } });
    expect(LiveSuggestions.ownMarksWellFormed(doc.getXmlFragment('body'), ADA.key)).toBe(false);
    cellAt(table, 0, 0).removeAttribute(CELL_MERGE);
    set(cellAt(table, 0, 0), CELL_SPLIT, { ...mark('s'), before: {} });
    expect(LiveSuggestions.ownMarksWellFormed(doc.getXmlFragment('body'), ADA.key)).toBe(false);
    expect(LiveSuggestions.ownMarksWellFormed(doc.getXmlFragment('body'), BEN.key)).toBe(true);
  });

  it('reads a merge that stays as merged, its mark gone', () => {
    const { doc, table } = tableDoc([
      [c('a'), c('b')],
      [c('c'), c('d')],
      [c('e'), c('f')],
    ]);
    suggestMerge(table, { top: 0, left: 0, bottom: 3, right: 1 });
    table.delete(1, 1);
    set(cellAt(table, 0, 0), 'rowspan', 2);
    const merged = reading(doc, ADA.key);
    reject(doc, 'm1');
    expect(reading(doc, ADA.key)).toBe(merged);
  });
});
