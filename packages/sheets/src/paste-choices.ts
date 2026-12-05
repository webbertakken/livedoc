// The Paste formatting chip's choices (docs/specs/029-sheets/grid-and-editing.md "Clipboard", D822): after a paste
// whose cells carry formats, Keep Source Formatting, Paste Values Only and Paste Format Only, each worked out before
// the paste lands as the cells it leaves, over the cells as they were. Only a paste that changes cells alone offers
// them, so each choice is one cells write that holds whatever happened in between.
import type { GridRange } from './address';
import { cellImage } from './changesets/after-image';
import { replacingFormat, type PasteMode, type PasteResult } from './commands-paste';
import type { Workbook } from './engine/workbook';
import { cellKey, type Sheet } from './sheet';
import type { CellChange } from './store';

export type PasteChoice = 'keep' | 'values' | 'formats';

export const PASTE_CHOICES: readonly PasteChoice[] = ['keep', 'values', 'formats'];

export type PasteChoices = {
  sheetId: string;
  range: GridRange;
  // Each choice's cells, every pasted cell's input, format and note set outright.
  cells: Record<PasteChoice, CellChange[]>;
};

// The cells a paste writes when it writes cells alone to `sheetId`, else null.
function cellsAlone(result: PasteResult | null, sheetId: string): CellChange[] | null {
  if (!result || result.edits.length !== 1) return null;
  const [edit] = result.edits;
  return edit!.sheetId === sheetId && edit!.write.kind === 'cells' ? edit!.write.cells : null;
}

const carriesFormat = (ch: CellChange) =>
  !!ch.f && Object.values(ch.f).some((v) => v !== null && v !== undefined);

// `pasted` is the paste as it lands; `pasteAs` the same paste in another mode, both over the workbook before it lands.
export function pasteChoices(
  wb: Workbook,
  sheetId: string,
  pasted: PasteResult,
  pasteAs: (mode: PasteMode) => PasteResult | null,
): PasteChoices | null {
  const sheet = wb.sheet(sheetId);
  const keep = cellsAlone(pasted, sheetId);
  if (!sheet || !keep || !keep.some(carriesFormat)) return null;
  const values = cellsAlone(pasteAs('values'), sheetId);
  const formats = cellsAlone(pasteAs('formats'), sheetId);
  if (!values || !formats) return null;
  const byKey = (list: CellChange[]) => new Map(list.map((ch) => [cellKey(ch.r, ch.c), ch]));
  const valueOf = byKey(values);
  const formatOf = byKey(formats);
  const asValues: CellChange[] = [];
  const asFormats: CellChange[] = [];
  for (const { r, c } of keep) {
    const key = cellKey(r, c);
    const was = sheet.cells.get(key);
    const i = was?.input ?? null;
    const f = replacingFormat(was?.format);
    const n = was?.note ?? null;
    asValues.push({ r, c, i: valueOf.get(key)?.i ?? null, f, n });
    asFormats.push({ r, c, i, f: formatOf.get(key)?.f ?? null, n });
  }
  return { sheetId, range: pasted.range, cells: { keep, values: asValues, formats: asFormats } };
}

// The pasted cells as they are in `sheet`: equal while none of them has changed.
export function pastedPrint(sheet: Sheet, choices: PasteChoices): string {
  return choices.cells.keep.map(({ r, c }) => cellImage(sheet.cells.get(cellKey(r, c)))).join('\n');
}
