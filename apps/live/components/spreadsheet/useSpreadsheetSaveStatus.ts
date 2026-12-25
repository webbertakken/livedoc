'use client';

// A spreadsheet's save status in its title row (docs/specs/029-sheets/sheet-store.md "Leaving the page", D579): the
// document's sheet store's unsent writes, for whoever may edit it; This Browser for one saved only here, Saving while a
// write is still on its way to this browser's copy.
import { useMemo } from 'react';
import type { OfficeSaveStatusSource } from '@/components/office/office-save-status';
import { sheetStoreOf } from '@/components/sheets/sheet-store-client';
import { subscribeWritesPaused } from '@/lib/writes-paused';
import type { SheetsBridge } from '@/hooks/sheets/useSheetsBridge';

export function useSpreadsheetSaveStatus(
  bridge: SheetsBridge | null,
): OfficeSaveStatusSource | null {
  const store = bridge ? sheetStoreOf(bridge) : null;
  const canEdit = bridge?.canEdit ?? false;
  // The bridge says This Browser as its imports' access (useEditorState).
  const local = bridge?.importAccess === 'offline';
  return useMemo(() => {
    if (!store || !canEdit) return null;
    return {
      get: () => (local ? (store.unsent() > 0 ? 'saving' : 'this-browser') : store.saveStatus()),
      subscribe: (listener) => {
        const stopStore = store.subscribe(listener);
        const stopPaused = subscribeWritesPaused(listener);
        return () => {
          stopStore();
          stopPaused();
        };
      },
    };
  }, [store, canEdit, local]);
}
