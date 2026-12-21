// The Paste formatting chip's state and its picks (docs/specs/029-sheets/grid-and-editing.md "Clipboard", D822): the
// choices a paste carrying formats offers, the one in force, and the pasted cells as that choice left them, so the
// chip goes once any of them changes again.
import {
  pasteChoices,
  pastedPrint,
  type PasteChoice,
  type PasteChoices,
  type PasteMode,
  type PasteResult,
} from '@livedoc/sheets';
import { debugLog } from '@/lib/debug-log';
import type { SheetController } from './sheet-controller';

export type PasteChip = PasteChoices & { chosen: PasteChoice; print: string };

/** What the chip's menu says each choice is. */
export const PASTE_CHOICE_LABELS: Record<PasteChoice, string> = {
  keep: 'Keep Source Formatting',
  values: 'Paste Values Only',
  formats: 'Paste Format Only',
};

type Chipped = Pick<SheetController, 'store' | 'sheet' | 'setPasteChip'>;

// The choices of an Editor's paste about to land, worked out over the cells as they are; null where none is offered.
export function pasteChipChoices(
  c: Pick<SheetController, 'workbook' | 'sheet' | 'canShape'>,
  pasted: PasteResult,
  pasteAs: ((mode: PasteMode) => PasteResult | null) | undefined,
): PasteChoices | null {
  if (!pasteAs || !c.canShape) return null;
  return pasteChoices(c.workbook, c.sheet.id, pasted, pasteAs);
}

// After a paste landed: its chip, or none (any other paste puts the last one away).
export function offerPasteChip(c: Chipped, choices: PasteChoices | null): void {
  const sheet = choices && c.store.sheet(choices.sheetId);
  if (!choices || !sheet) return c.setPasteChip(null);
  debugLog('[sheet] paste formatting offered', { cells: choices.cells.keep.length });
  c.setPasteChip({ ...choices, chosen: 'keep', print: pastedPrint(sheet, choices) });
}

// A pick on the chip: the pasted cells rewritten as that choice leaves them, one undo step; the one in force, nothing.
export function pickPasteChoice(
  c: Chipped & Pick<SheetController, 'writeAll' | 'announce'>,
  chip: PasteChip,
  choice: PasteChoice,
): void {
  if (choice === chip.chosen) return;
  const write = { kind: 'cells' as const, cells: chip.cells[choice] };
  if (!c.writeAll([{ sheetId: chip.sheetId, write }], 'Paste')) {
    debugLog('[sheet] paste formatting refused', { choice });
    return;
  }
  debugLog('[sheet] paste formatting', { choice, cells: write.cells.length });
  const sheet = c.store.sheet(chip.sheetId);
  c.setPasteChip(sheet ? { ...chip, chosen: choice, print: pastedPrint(sheet, chip) } : null);
  c.announce(PASTE_CHOICE_LABELS[choice]);
}
