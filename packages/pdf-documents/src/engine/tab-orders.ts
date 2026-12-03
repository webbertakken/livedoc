// What each page says of its fields' tab order (docs/specs/035-pdf-documents/fields.md "Filling"): its `Tabs` name,
// read through the writer, which the engine's reader cannot read. Null for a page that says none.
import { PdfName, PdfRef, type PDF } from '@libpdf/core';

export function tabsOf(pdf: PDF): readonly (string | null)[] {
  return pdf.getPages().map((page) => {
    const said: unknown = page.dict.get('Tabs');
    const tabs: unknown = said instanceof PdfRef ? pdf.getObject(said) : said;
    return tabs instanceof PdfName ? tabs.value : null;
  });
}
