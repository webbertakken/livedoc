// What a sheet's layout holds that is content without a filled cell, by the empty document clean-up's test
// (docs/specs/013-workspace/empty-document-cleanup.md "Which documents"). The room asks it in SQL
// (apps/api/src/document-room/sheet-content-sql.ts).
import type { SheetLayout } from './sheet';

// Every part of a layout is one or the other, so a part added later is decided here: how the grid looks, or something
// somebody made on it.
const LAYOUT_PARTS: Record<keyof SheetLayout, 'look' | 'content'> = {
  rows: 'look',
  cols: 'look',
  rowSize: 'look',
  colSize: 'look',
  hiddenRows: 'look',
  hiddenCols: 'look',
  rowDepth: 'look',
  colDepth: 'look',
  rowCollapsed: 'look',
  colCollapsed: 'look',
  controlsAfter: 'look',
  frozenRows: 'look',
  frozenCols: 'look',
  merges: 'look',
  filter: 'content',
  filterViews: 'content',
  showGrid: 'look',
  showHeaders: 'look',
  colWidth: 'look',
  rowHeight: 'look',
  setupPending: 'look',
  tabColour: 'look',
  hidden: 'look',
  cardTables: 'content',
  names: 'content',
  protections: 'content',
  tables: 'content',
  rules: 'content',
  formatRules: 'content',
  bands: 'content',
  objects: 'content',
  print: 'content',
};

/** The parts of a layout that say only how its grid looks; any other, known or not, is content when it holds something. */
export const SHEET_LAYOUT_LOOK: readonly string[] = Object.entries(LAYOUT_PARTS).flatMap(
  ([part, is]) => (is === 'look' ? [part] : []),
);
