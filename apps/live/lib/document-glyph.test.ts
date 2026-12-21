import { describe, expect, it } from 'vitest';
import { documentGlyphOf } from './document-glyph';

// docs/specs/029-sheets/spreadsheet.md "In the Explorer": which placeholder a document's thumbnail shows.
describe('documentGlyphOf', () => {
  it('names a spreadsheet by its summary', () => {
    expect(documentGlyphOf({ spreadsheet: true })).toBe('spreadsheet');
  });

  it('names a spreadsheet by the kind it was made as, before its summary lands', () => {
    expect(documentGlyphOf({ tabKind: 'sheet' })).toBe('spreadsheet');
  });

  // docs/specs/035-pdf-documents/starting-and-finding.md "Finding it": a PDF document shows its page.
  it('names a PDF document by the kind it was made as', () => {
    expect(documentGlyphOf({ tabKind: 'pdf' })).toBe('pdf');
  });

  it('names every other document a diagram', () => {
    expect(documentGlyphOf({})).toBe('diagram');
    expect(documentGlyphOf({ tabKind: 'text-document' })).toBe('diagram');
    expect(documentGlyphOf({ tabKind: null })).toBe('diagram');
  });
});
