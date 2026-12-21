'use client';

// Every page's fields, each page's in its tab order (docs/specs/035-pdf-documents/fields.md "Filling": tab order
// across pages): read once a file while they are wanted, page after page, one ask at a time so the pages' own drawing
// goes between; none for a file with no form. Null until every page is read; failed where they could not be. Read
// again each time the pages are shown anew, as a field built is (building-fields.md "The field tools").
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
  shown = null,
  form,
  wanted,
}: {
  engine: Pick<PdfEngine, 'fields'> | null;
  // How many pages the file has.
  pages: number;
  // The pages as shown: another is read again.
  shown?: unknown;
  form: 'none' | 'fields' | 'xfa' | null;
  // Whether anything moves through the fields now.
  wanted: boolean;
}): PdfFormFieldsRead {
  const [read, setRead] = useState<{
    by: unknown;
    shown: unknown;
    fields: PdfFormFields | null;
  } | null>(null);
  const reading = wanted && engine !== null && form !== null && form !== 'none';
  // The last read of this file stays while the pages shown anew are read.
  const last = read?.by === engine ? read : null;
  const held = last?.shown === shown ? last : null;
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
        if (!gone) setRead({ by: engine, shown, fields: null });
        return;
      }
      if (!gone) setRead({ by: engine, shown, fields });
    })();
    return () => {
      gone = true;
    };
  }, [reading, held, engine, pages, shown]);
  const none = form === 'none' && engine !== null;
  return useMemo(() => {
    if (none) return NONE_READ;
    if (!last) return READING;
    return last.fields ? { fields: last.fields, failed: false } : FAILED;
  }, [none, last]);
}
