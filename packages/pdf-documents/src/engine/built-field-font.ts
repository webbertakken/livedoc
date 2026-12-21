// A built field's font in the file (docs/specs/035-pdf-documents/building-fields.md "In the file"): the standard face
// named by its standard resource name in the form's `DR`, added where the form lacks it, and the field's `DA` naming
// it with its size and colour.
import { PdfDict, PdfName, PdfRef, type PDF, type PDFForm } from '@libpdf/core';
import {
  BUILT_FIELD_FONT_RESOURCES,
  type BuiltFieldFont,
  type BuiltFieldLook,
} from '../built-field-look';
import { colourOperands } from './built-field-colour';

/** The words' `DA` of a look: its font by resource name, its size (0 for Auto) and its colour. */
export const defaultAppearanceOf = (look: BuiltFieldLook): string =>
  `/${BUILT_FIELD_FONT_RESOURCES[look.font]} ${look.fontSize} Tf ${colourOperands(look.textColour)} rg`;

/**
 * The form's `DR` font for a face, added under its standard name where the form holds none of that name; the form's
 * own is kept as it is.
 */
export function fontResource(pdf: PDF, form: PDFForm, font: BuiltFieldFont): PdfRef | PdfDict {
  const name = BUILT_FIELD_FONT_RESOURCES[font];
  const resolve = (ref: PdfRef) => pdf.getObject(ref);
  const held = form.acroForm().getDefaultResources()?.getDict('Font', resolve)?.get(name);
  if (held instanceof PdfRef || held instanceof PdfDict) return held;
  const ref = pdf.register(
    PdfDict.of({
      Type: PdfName.of('Font'),
      Subtype: PdfName.of('Type1'),
      BaseFont: PdfName.of(font),
      Encoding: PdfName.of('WinAnsiEncoding'),
    }),
  );
  form.acroForm().addFontToResources(ref, name);
  return ref;
}
