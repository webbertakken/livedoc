// The Spreadsheet category's tile (docs/specs/029-sheets/plan-links.md "Starts and tours"): a new blank spreadsheet,
// linked from the tab by a Spreadsheet slot; the editor makes it rather than placing a Sheet element. Spread into
// PALETTE_TILES via PLAN_TILES.
import { SheetArt } from '@/components/sheets/sheet-art';
import type { PaletteTileDef } from './palette-tile-defs';

export const PLAN_SHEET_TILES: PaletteTileDef[] = [
  {
    id: 'plan:sheet',
    section: 'plan-sheets',
    label: 'Add Spreadsheet',
    caption: 'Spreadsheet',
    description: 'A new spreadsheet: cells, formulas, formatting, sort and filter.',
    noTint: true,
    action: { type: 'shape', kind: 'plan-sheet' },
    icon: <SheetArt size={18} />,
  },
];
