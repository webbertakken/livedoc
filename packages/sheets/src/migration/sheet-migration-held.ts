// Which of a sheet's columns the Sheets migration must keep (docs/specs/029-sheets/migration.md "In place", D534): a
// Controls column goes only while no cell lies in it and no formula of the workbook reads it, so nothing typed is lost
// and no formula changes. Pure; the room reads the cells and formulas.
//
// A reference it cannot place by ids (by a sheet's title, to a table, or with a corner gone) holds every column asked
// about: a column is kept whenever it might be read.
import { layoutIndex } from '../layout';
import type { SheetLayout, StoredFormula, StoredRef } from '../sheet';

export type HeldColumnsInput = {
  readonly sheetId: string;
  readonly title: string;
  readonly layout: SheetLayout;
  // The columns asked about: the sheet's Controls columns.
  readonly asked: readonly string[];
  // The columns a cell of the sheet lies in.
  readonly filled: ReadonlySet<string>;
  // Every formula of the workbook, with the sheet it is on.
  readonly formulas: readonly { readonly sheetId: string; readonly formula: StoredFormula }[];
};

const sameTitle = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// The column positions a reference to this sheet reads, or `all` when it cannot be placed.
function readSpan(
  ref: StoredRef,
  colPos: ReadonlyMap<string, number>,
): { from: number; to: number } | 'all' {
  if (ref.t !== undefined) return 'all';
  if (ref.c1 === undefined) return { from: 0, to: Number.POSITIVE_INFINITY };
  const a = colPos.get(ref.c1);
  const b = ref.open === 'c' ? Number.POSITIVE_INFINITY : colPos.get(ref.c2 ?? ref.c1);
  if (a === undefined || b === undefined) return 'all';
  return { from: Math.min(a, b), to: Math.max(a, b) };
}

/** The columns asked about that a cell lies in or a formula of the workbook reads. */
export function columnsHeld(input: HeldColumnsInput): Set<string> {
  const held = new Set(input.asked.filter((c) => input.filled.has(c)));
  const { colPos } = layoutIndex(input.layout);
  const open = () => input.asked.filter((c) => !held.has(c));
  for (const { sheetId, formula } of input.formulas) {
    for (const ref of formula.r) {
      if (open().length === 0) return held;
      const onThis =
        ref.s !== undefined
          ? ref.s === input.sheetId
          : ref.st !== undefined
            ? sameTitle(ref.st, input.title)
            : sheetId === input.sheetId;
      if (!onThis) continue;
      const span = ref.st !== undefined && ref.s === undefined ? 'all' : readSpan(ref, colPos);
      for (const c of open()) {
        const at = colPos.get(c);
        if (span === 'all' || (at !== undefined && at >= span.from && at <= span.to)) held.add(c);
      }
    }
  }
  return held;
}
