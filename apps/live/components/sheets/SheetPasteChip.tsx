'use client';

// The Paste formatting chip (docs/specs/029-sheets/grid-and-editing.md "Clipboard", D822): a clipboard button by the
// pasted range's bottom right opening Keep Source Formatting, Paste Values Only and Paste Format Only, the one in force
// ticked. Shown while the active cell stays in the range on its sheet and none of the pasted cells has changed since;
// Escape in it puts it away.
import { useEffect, useMemo, useState, type KeyboardEvent } from 'react';
import { PASTE_CHOICES, pastedPrint, type PasteChoice } from '@livedoc/sheets';
import { PasteMenuIcon } from '@/components/palette/context-menu-icons';
import { OfficeMenuPanel } from '@/components/office/OfficeMenuPanel';
import { OfficePopup } from '@/components/office/OfficePopup';
import type { OfficeActions, OfficeEntry } from '@/lib/office/office-catalogue';
import { currentOfficePlatform } from '@/lib/office/office-platform';
import { shortcutTextOf } from '@/lib/office/shortcut-notation';
import { SPREADSHEET_SHORTCUTS } from '@/lib/spreadsheet/spreadsheet-shortcuts';
import { useSheetController } from './sheet-controller';
import { cellBox, mergeAt } from './sheet-geometry';
import { SheetCellSlot } from './SheetCellSlot';
import { PASTE_CHOICE_LABELS, pickPasteChoice, type PasteChip } from './sheet-paste-chip';

const CHIP_GAP_PX = 2;
export const PASTE_CHIP_LABEL = 'Paste formatting';

// Each choice's menu item; Paste Values Only shows its key (Ctrl+Shift+V).
const ITEM_ID: Record<PasteChoice, string> = {
  keep: 'paste-keep-source-formatting',
  values: 'paste-values-only',
  formats: 'paste-format-only',
};
const ENTRIES: readonly OfficeEntry[] = PASTE_CHOICES.map((choice) => ({
  kind: 'item',
  id: ITEM_ID[choice],
  label: PASTE_CHOICE_LABELS[choice],
  level: 'edit',
  status: 'built',
  checkable: 'radio',
  ...(choice === 'values' ? { shortcut: 'paste-values-only' } : {}),
}));

const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();

export function SheetPasteChip() {
  const c = useSheetController();
  const chip = c.pasteChip;
  const { r, c: col } = c.selection.active;
  const here = !!chip && chip.sheetId === c.sheet.id;
  const inside =
    here &&
    r >= chip.range.r1 &&
    r <= chip.range.r2 &&
    col >= chip.range.c1 &&
    col <= chip.range.c2;
  // Unchanged since the paste or the last pick: worked out again only as the sheet changes.
  const unchanged = useMemo(
    () => here && pastedPrint(c.sheet, chip) === chip.print,
    [here, c.sheet, chip],
  );
  const shown = inside && unchanged;
  const { setPasteChip } = c;
  // Once gone it stays gone: coming back to the range, or an undo putting the cells back, never brings it again.
  useEffect(() => {
    if (chip && !shown) setPasteChip(null);
  }, [chip, shown, setPasteChip]);
  if (!chip || !shown) return null;
  return <PasteChipBody chip={chip} />;
}

function PasteChipBody({ chip }: { chip: PasteChip }) {
  const c = useSheetController();
  const [trigger, setTrigger] = useState<HTMLButtonElement | null>(null);
  const [open, setOpen] = useState(false);
  const shortcutOf = useMemo(
    () => shortcutTextOf(SPREADSHEET_SHORTCUTS, currentOfficePlatform()),
    [],
  );
  const { range } = chip;
  const at = cellBox(
    c.geometry,
    range.r2,
    range.c2,
    c.scroll,
    mergeAt(c.geometry, range.r2, range.c2),
  );
  const actions: OfficeActions = Object.fromEntries(
    PASTE_CHOICES.map((choice) => [
      ITEM_ID[choice],
      {
        checked: chip.chosen === choice,
        run: () => {
          pickPasteChoice(c, chip, choice);
          c.focusGrid();
        },
      },
    ]),
  );
  const escape = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || open) return;
    e.preventDefault();
    c.setPasteChip(null);
    c.focusGrid();
  };
  return (
    <SheetCellSlot r={range.r2} c={range.c2}>
      <button
        ref={setTrigger}
        type="button"
        aria-label={PASTE_CHIP_LABEL}
        aria-haspopup="menu"
        aria-expanded={open}
        data-paste-chip=""
        className="absolute z-[8] flex size-chip items-center justify-center rounded-control border shadow-md outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus)"
        style={{
          left: Math.max(0, at.x + at.w + CHIP_GAP_PX),
          top: Math.max(0, at.y + at.h + CHIP_GAP_PX),
          backgroundColor: c.palette.surface,
          borderColor: c.palette.border,
          color: c.palette.text,
        }}
        onPointerDown={stop}
        onDoubleClick={stop}
        onKeyDown={escape}
        onClick={() => setOpen((v) => !v)}
      >
        <PasteMenuIcon />
      </button>
      {open ? (
        <OfficePopup anchor={trigger}>
          {/* The menu is drawn over the page but sits in the grid's tree: a press in it never reaches the grid. */}
          <div onPointerDown={stop} onDoubleClick={stop}>
            <OfficeMenuPanel
              entries={ENTRIES}
              actions={actions}
              shortcutOf={shortcutOf}
              trigger={trigger}
              initialFocus="first"
              placement="popup"
              label={PASTE_CHIP_LABEL}
              onClose={() => setOpen(false)}
              onDone={() => setOpen(false)}
            />
          </div>
        </OfficePopup>
      ) : null}
    </SheetCellSlot>
  );
}
