'use client';

// A page's visible certificate signatures (docs/specs/035-pdf-documents/signing.md "The page button"): over each signed
// signature field the page shows, a button named by its signer, time and state, in the page's tab sequence after its
// marks. Enter, Space, or a press while Select is in hand opens the Signatures panel on its row; with another tool in
// hand the pointer passes through to the page.
import type { PageField, PageMatrix } from '@livedoc/pdf-documents';
import { useContext } from 'react';
import { PdfSignedFieldsContext } from '@/lib/pdf-document/pdf-signed-fields';
import { signedFieldName } from '@/lib/pdf-document/pdf-signatures';
import { linkBox, percentStyle } from './PdfPageLinks';

export function PdfPageSignedFields({
  matrix,
  width,
  height,
  fields,
  pressable,
}: {
  // Page space to view space, as the picture under it was drawn.
  matrix: PageMatrix;
  // The page as it shows, in points.
  width: number;
  height: number;
  // The page's fields, of which the shown signed signature fields are offered.
  fields: readonly PageField[];
  // Whether a press is the button's: Select is in hand.
  pressable: boolean;
}) {
  const signed = useContext(PdfSignedFieldsContext);
  if (!signed) return null;
  return fields
    .filter((field) => field.type === 'signature' && field.signed && !field.hidden)
    .map((field) => {
      const at = signed.signatures.findIndex((signature) => signature.field === field.name);
      return (
        <button
          key={field.name}
          type="button"
          aria-label={signedFieldName(field, signed.signatures[at] ?? null)}
          data-pdf-signed-field={field.name}
          className={`${pressable ? 'cursor-pointer' : 'pointer-events-none'} absolute rounded-control outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus)`}
          style={percentStyle(linkBox(matrix, field.rect, width, height))}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() => signed.open(at >= 0 ? at : null)}
        />
      );
    });
}
