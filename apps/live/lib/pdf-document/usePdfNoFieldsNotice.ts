'use client';

// The no-fields notice (docs/specs/035-pdf-documents/fields.md "A PDF with no fields"): "This PDF has no fields. Use
// Text and Tick to fill it in." shown once per document, in this browser, the first time a fill mark's tool is taken
// on a PDF with no fields. The documents it was shown for are kept in this browser, the latest
// PDF_READING_DOCUMENTS_MAX of them; where the browser keeps nothing it shows once per open.
import { useEffect, useState } from 'react';
import { debugLog } from '@/lib/debug-log';
import { readLocalStorageSafe, writeLocalStorageSafe } from '@/lib/local-storage-safe';
import { PDF_READING_DOCUMENTS_MAX } from './pdf-reading';

/** The one key a browser keeps the documents the notice was shown for under, the latest first. */
export const PDF_NO_FIELDS_NOTICED_KEY = 'livedoc:v2:pdf-no-fields-noticed';

function noticed(): string[] {
  try {
    const kept: unknown = JSON.parse(readLocalStorageSafe(PDF_NO_FIELDS_NOTICED_KEY) ?? '[]');
    return Array.isArray(kept) ? kept.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

/** Whether the notice was already shown for this document in this browser. */
export const noFieldsNoticed = (documentId: string): boolean => noticed().includes(documentId);

/** Keeps that the notice was shown for this document, the latest documents' alone. */
export function noteNoFieldsNotice(documentId: string): void {
  const latest = [documentId, ...noticed().filter((id) => id !== documentId)].slice(
    0,
    PDF_READING_DOCUMENTS_MAX,
  );
  writeLocalStorageSafe(PDF_NO_FIELDS_NOTICED_KEY, JSON.stringify(latest));
}

export function usePdfNoFieldsNotice({
  documentId,
  noFields,
  filling,
}: {
  documentId: string;
  // Whether the open PDF has no fields: no form at all.
  noFields: boolean;
  // Whether a fill mark's tool is in hand.
  filling: boolean;
}): boolean {
  const [shown, setShown] = useState(false);
  if (!shown && noFields && filling && !noFieldsNoticed(documentId)) setShown(true);
  useEffect(() => {
    if (!shown) return;
    noteNoFieldsNotice(documentId);
    debugLog('[pdf] no-fields-notice');
  }, [shown, documentId]);
  return shown;
}
