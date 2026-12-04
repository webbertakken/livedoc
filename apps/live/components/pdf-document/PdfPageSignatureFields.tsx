'use client';

// Signing by keyboard (docs/specs/035-pdf-documents/accessibility.md "Keyboard alone"; signing.md "Drawn signatures":
// Placing): while the Sign tool is in hand, a control over each signature field the page shows, in the page's tab
// sequence after its marks, named "Sign in <field>". Enter or Space on one places the signature into that field as a
// press does. The pointer passes through them to the page, whose press places it already.
import type { PageField, PageMatrix } from '@livedoc/pdf-documents';
import { linkBox, percentStyle } from './PdfPageLinks';

/** A signature field's control's name: the label the file gives it, else its name. */
export const signInFieldName = (field: PageField): string => `Sign in ${field.label || field.name}`;

export function PdfPageSignatureFields({
  matrix,
  width,
  height,
  fields,
  onSign,
}: {
  // Page space to view space, as the picture under it was drawn.
  matrix: PageMatrix;
  // The page as it shows, in points.
  width: number;
  height: number;
  // The page's fields, of which the shown signature fields are offered.
  fields: readonly PageField[];
  onSign: (field: PageField) => void;
}) {
  return fields
    .filter((field) => field.type === 'signature' && !field.hidden)
    .map((field) => (
      <button
        key={field.name}
        type="button"
        aria-label={signInFieldName(field)}
        data-pdf-sign-field={field.name}
        className="pointer-events-none absolute rounded-control outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus)"
        style={percentStyle(linkBox(matrix, field.rect, width, height))}
        onClick={() => onSign(field)}
      />
    ));
}
