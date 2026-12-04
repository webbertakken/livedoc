// The signature field a drawn signature is placed into (docs/specs/035-pdf-documents/signing.md "Drawn signatures":
// Placing): the first signature field of the page's that the file shows and the press lands inside.
import type { PageField, PagePoint } from '@livedoc/pdf-documents';

export function signatureFieldAt(fields: readonly PageField[], at: PagePoint): PageField | null {
  return (
    fields.find(({ type, hidden, rect: [left, bottom, right, top] }) => {
      if (type !== 'signature' || hidden) return false;
      return at.x >= left && at.x <= right && at.y >= bottom && at.y <= top;
    }) ?? null
  );
}
