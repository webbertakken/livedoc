'use client';

// Forget All Entries (docs/specs/035-pdf-documents/fields.md "Filling", remembered entries): empties what this person's
// PDF text fields remembered in this browser, at once, counted; dimmed while nothing is kept.
import { useSyncExternalStore } from 'react';
import {
  PDF_REMEMBERED_ENTRIES_CHANGED,
  rememberedEntriesStorage,
  rememberedEntriesStore,
} from '@/lib/pdf-document/pdf-remembered-entries';
import { track } from '@/lib/telemetry';
import { SETTINGS_ROW_BUTTON, SettingsRowShell } from './SettingsRowShell';
import type { SettingsForgetPdfEntriesRowSpec } from './settings-catalogue';

function subscribe(changed: () => void): () => void {
  window.addEventListener(PDF_REMEMBERED_ENTRIES_CHANGED, changed);
  window.addEventListener('storage', changed);
  return () => {
    window.removeEventListener(PDF_REMEMBERED_ENTRIES_CHANGED, changed);
    window.removeEventListener('storage', changed);
  };
}

export function SettingsForgetPdfEntriesRow({
  row,
  person,
}: {
  row: SettingsForgetPdfEntriesRowSpec;
  // The person whose entries these are; none while the session is not known yet.
  person: string | null;
}) {
  const store = person ? rememberedEntriesStore(rememberedEntriesStorage(), person) : null;
  const names = useSyncExternalStore(
    subscribe,
    () => (store ? Object.keys(store.read()).length : 0),
    () => 0,
  );
  return (
    <SettingsRowShell
      row={row}
      control={
        <button
          type="button"
          disabled={names === 0}
          aria-describedby={`${row.key}-description`}
          className={SETTINGS_ROW_BUTTON}
          onClick={() => {
            track('Pdf', 'Cleared', 'RememberedEntries');
            store?.forget();
          }}
        >
          Forget All
        </button>
      }
    />
  );
}
