// A page's list of annotations as the bake reads and adds to it (docs/specs/035-pdf-documents/saving.md "What is kept
// untouched"): the list held in the page before anything is added to it or removed, and a mark named as the reader
// names it. Shared by the marks' and the threads' writing.
import { PdfArray, PdfDict, PdfRef, type PDF, type PdfObject, type PDFPage } from '@libpdf/core';

/** A page's list of marks and fields where the page names it as an object of its own; null where it holds it. */
export function listApart(pdf: PDF, page: PDFPage): PdfArray | null {
  const named = page.dict.get('Annots');
  const list = named instanceof PdfRef ? pdf.getObject(named) : null;
  return list instanceof PdfArray ? list : null;
}

/**
 * Holds a page's list of marks and fields in the page itself, before anything is added to it or removed from it.
 * Most software writes the list as an object of its own, and the writer then sees no list at all: it would write a
 * new one holding only what was added, so every mark and field the page had would be gone from it, and it would
 * find nothing to remove (saving.md "What is kept untouched").
 */
export function holdList(pdf: PDF, page: PDFPage): void {
  const list = listApart(pdf, page);
  if (list) page.dict.set('Annots', PdfArray.of(...list));
}

/** A mark as the reader names it: its own name, else its object. */
export function nameOf(pdf: PDF, entry: PdfObject): string | null {
  const mark = entry instanceof PdfRef ? pdf.getObject(entry) : entry;
  if (!(mark instanceof PdfDict)) return null;
  const own = mark.getString('NM')?.asString();
  if (own) return own;
  return entry instanceof PdfRef ? `o:${entry.objectNumber}` : null;
}
