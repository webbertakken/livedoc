'use client';

// The values people filled in, drawn into the file's fields (docs/specs/035-pdf-documents/fields.md "Filling": a value
// filled shows on the page for everyone, drawn by the file's own form). Whoever filled one, the engine is told every
// value, and then the key changes, so the pages, tiles and thumbnails drawn before are drawn again.
import { useEffect, useState } from 'react';
import type * as Y from 'yjs';
import { PdfLiveChanges, type PdfEngine } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';

/** A key that changes each time the engine has been told the values: empty while none was ever filled. */
export function usePdfFieldValues(
  engine: Pick<PdfEngine, 'showFieldValues'> | null,
  doc: Y.Doc | null,
): string {
  const [key, setKey] = useState('');
  useEffect(() => {
    if (!engine || !doc) return;
    const root = doc.getMap('fieldValues');
    let told = 0;
    let gone = false;
    const tell = () => {
      const values = PdfLiveChanges.fieldValues(doc);
      // Nothing filled and nothing told: the pages are as the file has them.
      if (values.length === 0 && told === 0) return;
      const now = (told += 1);
      void engine.showFieldValues(values).then(
        () => {
          if (!gone && now === told) setKey(`fields-${now}`);
        },
        (error: unknown) => debugLog(`[pdf] field-values-failed reason=${String(error)}`),
      );
    };
    tell();
    root.observeDeep(tell);
    return () => {
      gone = true;
      root.unobserveDeep(tell);
    };
  }, [engine, doc]);
  return key;
}
