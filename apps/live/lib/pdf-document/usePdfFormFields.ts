'use client';

// Every page's fields, each page's in its tab order (docs/specs/035-pdf-documents/fields.md "Filling": tab order
// across pages): read once a file while they are wanted, page after page, one ask at a time so the pages' own drawing
// goes between; none for a file with no form. Null until every page is read.
import { useEffect, useState } from 'react';
import type { PageField, PdfEngine } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';

export type PdfFormFields = readonly (readonly PageField[])[];

const NO_FIELDS: PdfFormFields = [];

export function usePdfFormFields({
  engine,
  pages,
  form,
  wanted,
}: {
  engine: Pick<PdfEngine, 'fields'> | null;
  // How many pages the file has.
  pages: number;
  form: 'none' | 'fields' | 'xfa' | null;
  // Whether anything moves through the fields now.
  wanted: boolean;
}): PdfFormFields | null {
  const [read, setRead] = useState<{ by: unknown; fields: PdfFormFields } | null>(null);
  const reading = wanted && engine !== null && form !== null && form !== 'none';
  const held = read?.by === engine ? read.fields : null;
  useEffect(() => {
    if (!reading || held) return;
    let gone = false;
    void (async () => {
      const fields: (readonly PageField[])[] = [];
      try {
        for (let index = 0; index < pages && !gone; index += 1)
          fields.push(await engine.fields(index));
      } catch (error) {
        debugLog(`[pdf] form-fields-failed reason=${String(error)}`);
        return;
      }
      if (!gone) setRead({ by: engine, fields });
    })();
    return () => {
      gone = true;
    };
  }, [reading, held, engine, pages]);
  if (form === 'none' && engine) return NO_FIELDS;
  return held;
}
