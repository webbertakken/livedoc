'use client';

// A PDF document's pictures and shapes as the surface holds them (docs/specs/035-pdf-documents/objects.md): their
// edits, drawn in every mode; the Object tool and Format's actions on the object it selects, in Editing; and each
// page's drawing count, its text's and its objects' together, for its thumbnail.
import { useMemo } from 'react';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { usePdfObjectActions } from './usePdfObjectActions';
import { usePdfObjectEdits, type PdfObjectEdits, type PdfObjectLive } from './usePdfObjectEdits';
import type { PdfTextEdits } from './usePdfTextEdits';

export function usePdfObjects(
  live: PdfObjectLive | null,
  text: PdfTextEdits,
  writable: boolean,
  editing: boolean,
): {
  edits: PdfObjectEdits;
  actions: OfficeActions;
  drawings: ReadonlyMap<number, number>;
} {
  const edits = usePdfObjectEdits(live, writable);
  const actions = usePdfObjectActions(edits, text, editing);
  const drawings = useMemo(() => {
    const sum = new Map(text.drawings);
    for (const [page, count] of edits.drawings) sum.set(page, (sum.get(page) ?? 0) + count);
    return sum;
  }, [text.drawings, edits.drawings]);
  return { edits, actions, drawings };
}
