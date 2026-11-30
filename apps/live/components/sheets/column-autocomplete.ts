// Enable Autocomplete (docs/specs/029-sheets/settings.md "Suggestion controls", D572): the texts of the edited cell's
// column, nearest first, and the one of them that completes what is typed. Pure, so the rule is tested without a grid.
import { cellKey, type Cell } from '@livedoc/sheets';

/** The most cells of the column read as an edit starts (safe 1,000..100,000): the nearest, so a long column costs
 * the same as a short one. */
export const AUTOCOMPLETE_CELLS_MAX = 10_000;

type ColumnSource = {
  readonly layout: { readonly rows: readonly string[]; readonly cols: readonly string[] };
  readonly cells: ReadonlyMap<string, Cell>;
};

/** Column `c`'s texts but row `r`'s, nearest first, each once (case aside, as first met). */
export function columnTexts(
  sheet: ColumnSource,
  r: number,
  c: number,
  max = AUTOCOMPLETE_CELLS_MAX,
): string[] {
  const colId = sheet.layout.cols[c];
  const rows = sheet.layout.rows;
  if (colId === undefined) return [];
  const seen = new Set<string>();
  const texts: string[] = [];
  const read = (row: number) => {
    const rowId = rows[row];
    const input = rowId === undefined ? undefined : sheet.cells.get(cellKey(rowId, colId))?.input;
    if (!input || !('s' in input) || input.s === '') return;
    const key = input.s.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    texts.push(input.s);
  };
  // Outwards from the edited row: one above, one below, then two of each, and so on.
  const order: number[] = [];
  for (let step = 1; order.length < max && (r - step >= 0 || r + step < rows.length); step++) {
    if (r - step >= 0) order.push(r - step);
    if (order.length < max && r + step < rows.length) order.push(r + step);
  }
  order.forEach(read);
  return texts;
}

/** The text completing `draft`: the only one of `texts` that starts with it (case aside) and is longer, else null. */
export function completionOf(texts: readonly string[], draft: string): string | null {
  if (draft === '' || draft.startsWith('=') || draft.includes('\n')) return null;
  const typed = draft.toLowerCase();
  const fits = texts.filter((t) => t.toLowerCase().startsWith(typed));
  if (fits.length !== 1) return null;
  const [only] = fits as [string];
  return only.length > draft.length ? only : null;
}
