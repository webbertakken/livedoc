'use client';

// A page's fields (docs/specs/035-pdf-documents/fields.md "Filling"; signing.md "The page button"): read once its
// picture is drawn, again for each drawer, since a value filled is another drawer; only while filling wants them, or
// the file has signatures whose buttons the page shows. The last read stays until the next arrives.
import { useContext, useEffect, useState } from 'react';
import type { PageField, PdfEngine } from '@livedoc/pdf-documents';
import type { PdfPageDrawer } from './pdf-page-drawer';
import { PdfSignedFieldsContext } from './pdf-signed-fields';

export function usePdfPageFields(
  engine: Pick<PdfEngine, 'fields'>,
  index: number,
  // The drawer the page's picture was drawn by; none until it is drawn.
  drawnBy: PdfPageDrawer | null,
  // Filling wants them.
  filling: boolean,
): readonly PageField[] | null {
  const signed = useContext(PdfSignedFieldsContext);
  const wanted = filling || signed !== null;
  const [held, setHeld] = useState<{ by: PdfPageDrawer; fields: readonly PageField[] } | null>(
    null,
  );
  useEffect(() => {
    if (!drawnBy || !wanted || held?.by === drawnBy) return;
    let gone = false;
    void engine.fields(index).then((read) => {
      if (!gone) setHeld({ by: drawnBy, fields: read });
    });
    return () => {
      gone = true;
    };
  }, [drawnBy, held, wanted, engine, index]);
  return held?.fields ?? null;
}
