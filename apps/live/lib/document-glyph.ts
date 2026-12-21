import type { CreationTabKind } from '@livedoc/api-schema';

// The placeholder a document's thumbnail shows when it has no picture (docs/specs/006-document/document-snapshots.md,
// docs/specs/029-sheets/spreadsheet.md "In the Explorer", docs/specs/035-pdf-documents/starting-and-finding.md
// "Finding it"): a spreadsheet's grid, a PDF's page, else the undrawn diagram.
export type DocumentGlyph = 'diagram' | 'spreadsheet' | 'pdf';

/** A list's document: its room's summary says spreadsheet, or it was made as one (before its summary lands). */
export function documentGlyphOf(doc: {
  spreadsheet?: true;
  tabKind?: CreationTabKind | null;
}): DocumentGlyph {
  if (doc.spreadsheet || doc.tabKind === 'sheet') return 'spreadsheet';
  return doc.tabKind === 'pdf' ? 'pdf' : 'diagram';
}
