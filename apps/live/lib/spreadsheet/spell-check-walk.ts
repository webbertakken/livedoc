// Spell Check's walk (docs/specs/029-sheets/settings.md "Spelling"): the text cells of the shown sheets in the order
// the card visits them (across each row, then down; the active sheet from the active cell, then the sheets after it,
// wrapping round), and the next misspelt word along it. Pure but for the checker it is given, so the order is tested
// without a grid.
import { splitCellKey, type Cell } from '@livedoc/sheets';
import { checkableWords } from '@/lib/spelling/spelling-words';

/** The most cells whose words go to the checker at once (safe 50..5,000): a large workbook never stalls typing. */
export const SPELL_CHECK_CELLS_PER_STEP = 500;

export type SpellSheet = {
  readonly id: string;
  readonly layout: {
    readonly rows: readonly string[];
    readonly cols: readonly string[];
    readonly hiddenRows?: readonly string[];
    readonly hiddenCols?: readonly string[];
  };
  readonly cells: ReadonlyMap<string, Cell>;
};

/** A place on the walk: a cell, and where in its text the walk stands. */
export type SpellPlace = { readonly sheetId: string; readonly r: number; readonly c: number };
export type SpellCell = SpellPlace & { readonly text: string };
/** A misspelt word: its cell and its UTF-16 offsets in the cell's text. */
export type SpellMisspelling = SpellPlace & {
  readonly from: number;
  readonly to: number;
  readonly word: string;
};

/** A sheet's text cells in rows and columns not hidden, across each row, then down. */
export function textCells(sheet: SpellSheet): SpellCell[] {
  const rowAt = new Map(sheet.layout.rows.map((id, i) => [id, i]));
  const colAt = new Map(sheet.layout.cols.map((id, i) => [id, i]));
  const hidden = new Set([...(sheet.layout.hiddenRows ?? []), ...(sheet.layout.hiddenCols ?? [])]);
  const found: SpellCell[] = [];
  for (const [key, cell] of sheet.cells) {
    const input = cell.input;
    if (!input || !('s' in input) || input.s === '') continue;
    const ids = splitCellKey(key);
    const r = rowAt.get(ids.r);
    const c = colAt.get(ids.c);
    if (r === undefined || c === undefined || hidden.has(ids.r) || hidden.has(ids.c)) continue;
    found.push({ sheetId: sheet.id, r, c, text: input.s });
  }
  return found.sort((a, b) => a.r - b.r || a.c - b.c);
}

const before = (a: SpellPlace, b: SpellPlace) => a.r < b.r || (a.r === b.r && a.c < b.c);

/**
 * Every text cell once, from `start` round to it again: the start sheet's cells from `start` on (the start cell first),
 * the sheets after it, the sheets before it, then the start sheet's cells before `start`.
 */
export function walkOrder(sheets: readonly SpellSheet[], start: SpellPlace): SpellCell[] {
  const at = Math.max(
    0,
    sheets.findIndex((s) => s.id === start.sheetId),
  );
  const own = sheets[at] ? textCells(sheets[at]) : [];
  const fromStart = own.filter((cell) => !before(cell, start));
  const beforeStart = own.filter((cell) => before(cell, start));
  const others = [...sheets.slice(at + 1), ...sheets.slice(0, at)].flatMap(textCells);
  return [...fromStart, ...others, ...beforeStart];
}

/**
 * The first misspelt word along `order` after `offset` in its first cell (the start cell's words before `offset` come
 * last, so the walk wraps round to them), or null with none. `check` names the misspelt words among those given;
 * `skip` sets a word aside (the personal dictionary, Ignore).
 */
export async function nextMisspelling(
  order: readonly SpellCell[],
  offset: number,
  check: (words: readonly string[]) => Promise<ReadonlySet<string>>,
  skip: (word: string) => boolean,
  perStep = SPELL_CHECK_CELLS_PER_STEP,
): Promise<SpellMisspelling | null> {
  const first = order[0];
  // The start cell's words before the offset, read after every other cell.
  const tail: SpellCell[] = first && offset > 0 ? [first] : [];
  const stops = [...order, ...tail];
  for (let i = 0; i < stops.length; i += perStep) {
    const step = stops.slice(i, i + perStep);
    const words = step.map((cell, j) => {
      const all = checkableWords(cell.text).filter((w) => !skip(w.word));
      const index = i + j;
      if (index === 0 && first) return all.filter((w) => w.from >= offset);
      if (index === order.length && tail.length) return all.filter((w) => w.from < offset);
      return all;
    });
    const misspelt = await check([...new Set(words.flat().map((w) => w.word))]);
    for (let j = 0; j < step.length; j++) {
      const hit = words[j]!.find((w) => misspelt.has(w.word));
      if (hit) {
        const cell = step[j]!;
        return {
          sheetId: cell.sheetId,
          r: cell.r,
          c: cell.c,
          from: hit.from,
          to: hit.to,
          word: hit.word,
        };
      }
    }
  }
  return null;
}

/** The cell's text with the misspelling replaced, or null when the word is no longer where it was. */
export function changedText(text: string, m: SpellMisspelling, by: string): string | null {
  if (text.slice(m.from, m.to) !== m.word) return null;
  return text.slice(0, m.from) + by + text.slice(m.to);
}
