import type { CreationTabKind, PdfDocumentFacts } from '@livedoc/api-schema';

// The placeholder a document's thumbnail shows when it has no picture (docs/specs/006-document/document-snapshots.md,
// docs/specs/029-sheets/spreadsheet.md "In the Explorer", docs/specs/035-pdf-documents/starting-and-finding.md
// "Finding it"): a spreadsheet's grid; a PDF's page, with a lock where it is protected and a warning where LiveDoc
// cannot read it; else the undrawn diagram.
export type DocumentGlyph = 'diagram' | 'spreadsheet' | 'pdf' | 'pdf-protected' | 'pdf-unreadable';

/** A list's document: its room's summary says what it is, or it was made as one (before its summary lands). */
export function documentGlyphOf(doc: {
  spreadsheet?: true;
  tabKind?: CreationTabKind | null;
  pdf?: PdfDocumentFacts;
}): DocumentGlyph {
  if (doc.spreadsheet || doc.tabKind === 'sheet') return 'spreadsheet';
  if (doc.pdf?.protected) return 'pdf-protected';
  if (doc.pdf?.unreadable) return 'pdf-unreadable';
  return doc.pdf || doc.tabKind === 'pdf' ? 'pdf' : 'diagram';
}
