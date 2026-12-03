'use client';

// Every page's fields, each page's in its tab order (docs/specs/035-pdf-documents/fields.md "Filling": tab order
// across pages): read once a file while they are wanted, page after page, one ask at a time so the pages' own drawing
// goes between; none for a file with no form. Null until every page is read; failed where they could not be.
import { useEffect, useMemo, useState } from 'react';
import type { PageField, PdfEngine } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';

export type PdfFormFields = readonly (readonly PageField[])[];

/** Every page's fields once read (null until then), and whether they could not be. */
export type PdfFormFieldsRead = { readonly fields: PdfFormFields | null; readonly failed: boolean };

const READING: PdfFormFieldsRead = { fields: null, failed: false };
const FAILED: PdfFormFieldsRead = { fields: null, failed: true };
const NONE_READ: PdfFormFieldsRead = { fields: [], failed: false };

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
}): PdfFormFieldsRead {
  const [read, setRead] = useState<{ by: unknown; fields: PdfFormFields | null } | null>(null);
  const reading = wanted && engine !== null && form !== null && form !== 'none';
  const held = read?.by === engine ? read : null;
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
        if (!gone) setRead({ by: engine, fields: null });
        return;
      }
      if (!gone) setRead({ by: engine, fields });
    })();
    return () => {
      gone = true;
    };
  }, [reading, held, engine, pages]);
  const none = form === 'none' && engine !== null;
  return useMemo(() => {
    if (none) return NONE_READ;
    if (!held) return READING;
    return held.fields ? { fields: held.fields, failed: false } : FAILED;
  }, [none, held]);
}
