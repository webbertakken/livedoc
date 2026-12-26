// Selecting cells together, and keeping tables whole (docs/specs/034-text-documents/tables.md "In the editor"):
// prosemirror-tables' own plugin, whose repair of a table that does not add up (a width its column's other cells do not
// have, a cell too few) is a plain edit of the writing. It is an Editor's page that makes it: from somebody who may only
// suggest it is refused by the room, though all they did was open the document (review.md "How a suggestion is kept").
import { Plugin } from 'prosemirror-state';
import { tableEditing } from 'prosemirror-tables';

export function tableCellsPlugin({ mayRepair }: { mayRepair: () => boolean }): Plugin {
  const cells = tableEditing();
  const { appendTransaction } = cells.spec;
  return new Plugin({
    ...cells.spec,
    // Handed the same state twice it finds no table changed, so it repairs none and sees to the selection alone.
    appendTransaction: (transactions, before, after) =>
      appendTransaction?.call(cells, transactions, mayRepair() ? before : after, after),
  });
}
