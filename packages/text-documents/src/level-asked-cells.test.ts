// docs/specs/034-text-documents/review.md "Merging and splitting cells", "How a suggestion is kept": a Participant's own
// merge and split read, rejected, as the table before them, so the room takes them; a merge or split unmarked, marked
// as another, or whose snapshot is not what it replaced, asks for Editing.
import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { textDocumentLevelAsked } from './level-asked';
import { CELL_MERGE } from './live/live-names';
import {
  ADA,
  BEN,
  c,
  cellAt,
  set,
  suggestMerge,
  suggestSplit,
  tableDoc,
  type CellSpec,
} from './testing/suggested-cells';

/** The room's answer to `change` made on a replica of a stored table of these rows, sent by Ada. */
function asked(rows: CellSpec[][], change: (table: Y.XmlElement) => void) {
  const { doc } = tableDoc(rows);
  const stored = [Y.encodeStateAsUpdate(doc)];
  const replica = new Y.Doc({ gc: false });
  Y.applyUpdate(replica, stored[0]!);
  const vector = Y.encodeStateVector(replica);
  change(replica.getXmlFragment('body').get(0) as Y.XmlElement);
  return textDocumentLevelAsked(stored, Y.encodeStateAsUpdate(replica, vector), ADA.key);
}

const square = () => [
  [c('a'), c('b')],
  [c('c'), c('d')],
];
const all = { top: 0, left: 0, bottom: 2, right: 2 };

describe('textDocumentLevelAsked on merged and split cells', () => {
  it('lets a Participant suggest a merge and a split of their own', () => {
    expect(asked(square(), (table) => suggestMerge(table, all))).toBe('participate');
    expect(
      asked([[{ texts: ['a'], rs: 2, cs: 2 }], []], (table) => suggestSplit(table, 0, 0)),
    ).toBe('participate');
  });

  it('asks for Editing for a merge or split unmarked or marked as another', () => {
    expect(
      asked(square(), (table) => {
        suggestMerge(table, all);
        cellAt(table, 0, 0).removeAttribute(CELL_MERGE);
      }),
    ).toBe('edit');
    expect(asked(square(), (table) => suggestMerge(table, all, 'm1', BEN))).toBe('edit');
    expect(
      asked([[{ texts: ['a'], cs: 2 }]], (table) => suggestSplit(table, 0, 0, 's1', BEN)),
    ).toBe('edit');
  });

  it('asks for Editing for a merge whose snapshot is not what it replaced', () => {
    expect(
      asked(square(), (table) => {
        suggestMerge(table, all);
        const merged = cellAt(table, 0, 0);
        const mark = merged.getAttribute(CELL_MERGE) as unknown as {
          before: { cells: { attributes: Record<string, unknown> }[] };
        };
        mark.before.cells[3]!.attributes = { props: { background: '#000000' } };
        set(merged, CELL_MERGE, mark);
      }),
    ).toBe('edit');
  });
});
