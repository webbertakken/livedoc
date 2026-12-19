// The formula result preview (docs/specs/029-sheets/grid-and-editing.md "Formulas", D816): what a formula being
// typed gives now, worked out as Custom Formula Is is, keeping no value and no dependency. A draft that cannot be read
// yet is tried once more with its open quote and brackets closed.
import type { CellPos } from './address';
import type { Workbook } from './engine/workbook';
import type { Value } from './formula/values';
import { readTypedInput } from './typed-input';

const CLOSER: Record<string, string> = { '(': ')', '{': '}' };

/** The draft with an open quote closed, then every bracket still open, innermost first. */
export function closeOpenDraft(draft: string): string {
  const open: string[] = [];
  let quote: string | null = null;
  for (const ch of draft) {
    if (quote) {
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") quote = ch;
    else if (ch in CLOSER) open.push(CLOSER[ch]!);
    else if (ch === ')' || ch === '}') open.pop();
  }
  return draft + (quote ?? '') + open.reverse().join('');
}

/** What `draft` gives at `pos` now, or null when it is no formula or cannot be read even closed. */
export function previewFormula(
  wb: Workbook,
  sheetId: string,
  pos: CellPos,
  draft: string,
): Value | null {
  if (!draft.startsWith('=') || !wb.sheet(sheetId)) return null;
  const ctx = { ...wb.ctxFor(sheetId), here: pos };
  for (const text of [draft, closeOpenDraft(draft)]) {
    const read = readTypedInput(text, wb.locale, ctx);
    if (read.kind === 'value' && 'f' in read.input)
      return wb.evaluateAt(sheetId, pos.r, pos.c, read.input.f);
  }
  return null;
}
