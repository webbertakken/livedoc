import { describe, expect, it } from 'vitest';
import { applySheetWrite, inverseSheetWrite, type SheetWrite } from './store';
import type { Sheet } from './sheet';
import { makeSheets } from './testing/book';

const ctx = { now: 1, by: { id: 'p', name: 'P', color: '#000000' } };
const R = (i: number) => `s0r${i}`;
const C = (i: number) => `s0c${i}`;

const apply = (s: Sheet, w: SheetWrite) => applySheetWrite(s, w, ctx);
const layoutWrite = (
  ...changes: Extract<SheetWrite, { kind: 'layout' }>['changes']
): SheetWrite => ({
  kind: 'layout',
  changes,
});

const plainSheet = (): Sheet => makeSheets({ 'Sheet 1': {} }, { rows: 8, cols: 4 })[0]!;

// The deletion, a change someone made after it, then the undo made against the sheet as it is by then.
function undoAfter(s: Sheet, del: SheetWrite, since: SheetWrite): Sheet {
  const deleted = apply(s, del);
  const later = apply(deleted.sheet, since).sheet;
  return apply(later, inverseSheetWrite(s, deleted, later.layout)).sheet;
}

// docs/specs/029-sheets/sheet-store.md "Undo": an undo puts back what its layout change touched, nothing more.
describe('undoing a deletion over later changes', () => {
  it('keeps a merge and a name made since, and restores the ones the deletion shrank', () => {
    const shrinks = { r1: R(0), c1: C(0), r2: R(2), c2: C(1) };
    const s = apply(
      plainSheet(),
      layoutWrite({ k: 'merge', range: shrinks }, { k: 'name', name: 'Top', range: shrinks }),
    ).sheet;
    const fresh = { r1: R(5), c1: C(0), r2: R(6), c2: C(1) };
    const since = layoutWrite(
      { k: 'merge', range: fresh },
      { k: 'name', name: 'Later', range: fresh },
    );
    const back = undoAfter(s, layoutWrite({ k: 'deleteRows', ids: [R(2)] }), since);
    expect(back.layout.merges).toEqual([shrinks, fresh]);
    expect(back.layout.names).toEqual(
      expect.arrayContaining([
        { name: 'Top', ...shrinks },
        { name: 'Later', ...fresh },
      ]),
    );
  });

  it('leaves a shrunk merge someone unmerged since, and a filter replaced since', () => {
    const shrinks = { r1: R(0), c1: C(0), r2: R(2), c2: C(1) };
    const s = apply(
      plainSheet(),
      layoutWrite(
        { k: 'merge', range: shrinks },
        { k: 'filter', filter: { ...shrinks, conds: {} } },
      ),
    ).sheet;
    const left = { ...shrinks, r2: R(1) };
    const other = { r1: R(4), c1: C(0), r2: R(6), c2: C(2), conds: {} };
    const since = layoutWrite({ k: 'unmerge', range: left }, { k: 'filter', filter: other });
    const back = undoAfter(s, layoutWrite({ k: 'deleteRows', ids: [R(2)] }), since);
    expect(back.layout.merges).toBeUndefined();
    expect(back.layout.filter).toEqual(other);
  });

  it("puts a deleted column's filter condition back over the conditions set since", () => {
    const range = { r1: R(0), c1: C(0), r2: R(5), c2: C(2) };
    const s = apply(
      plainSheet(),
      layoutWrite({ k: 'filter', filter: { ...range, conds: { [C(1)]: { op: 'empty' } } } }),
    ).sheet;
    const since = layoutWrite({ k: 'filterCond', col: C(0), cond: { op: 'gt', a: '1' } });
    const back = undoAfter(s, layoutWrite({ k: 'deleteCols', ids: [C(1)] }), since);
    expect(back.layout.filter).toEqual({
      ...range,
      conds: { [C(0)]: { op: 'gt', a: '1' }, [C(1)]: { op: 'empty' } },
    });
  });
});
