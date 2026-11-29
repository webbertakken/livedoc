import type { CreationTabKind } from '@livedoc/api-schema';

// The placeholder a document's thumbnail shows when it has no picture (docs/specs/006-document/document-snapshots.md,
// docs/specs/029-sheets/spreadsheet.md "In the Explorer"): a spreadsheet's grid, else the undrawn diagram.
export type DocumentGlyph = 'diagram' | 'spreadsheet';

/** A list's document: its room's summary says spreadsheet, or it was made as one (before its summary lands). */
export function documentGlyphOf(doc: {
  spreadsheet?: true;
  tabKind?: CreationTabKind | null;
}): DocumentGlyph {
  return doc.spreadsheet || doc.tabKind === 'sheet' ? 'spreadsheet' : 'diagram';
}
