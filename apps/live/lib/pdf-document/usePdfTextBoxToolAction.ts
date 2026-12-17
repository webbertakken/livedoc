'use client';

// The Text box tool taken in hand (docs/specs/035-pdf-documents/editing-text.md "Boxes as objects": The Text box tool):
// the toolbar's Text box and Insert > Text box, checked while it is in hand; taking it again puts it down. Only in
// Editing, which only an Editor reaches.
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { INSERT_TEXT_BOX } from './pdf-menus';
import type { PdfTextEdits } from './usePdfTextEdits';

export function usePdfTextBoxToolAction(
  edits: Pick<PdfTextEdits, 'tool'>,
  editing: boolean,
): OfficeActions {
  const { tool } = edits;
  const inHand = useSyncExternalStore(tool.subscribe, tool.inHand, () => false);
  // Leaving Editing puts the tool down.
  useEffect(() => {
    if (!editing) tool.set(false);
  }, [editing, tool]);
  return useMemo(
    (): OfficeActions =>
      editing ? { [INSERT_TEXT_BOX]: { run: () => tool.set(!inHand), checked: inHand } } : {},
    [editing, inHand, tool],
  );
}
