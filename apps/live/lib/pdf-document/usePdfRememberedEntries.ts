'use client';

// Remembered entries on a PDF's surface (docs/specs/035-pdf-documents/fields.md "Filling", "remembered-entries"): while
// the person has turned them on, a value they typed into a single-line text field and left it with is kept in this
// browser, and what was kept for a field of the same name is offered on it. Off, nothing is kept or offered. The
// switches are read live from the person's preferences; the entries from this browser, as they change here or in
// another browser tab.
import { useCallback, useMemo, useSyncExternalStore } from 'react';
import type { PageField } from '@livedoc/pdf-documents';
import { PREFERENCES_CHANGED_EVENT, readUserPreferences } from '@/lib/user-preferences';
import {
  offeredEntries,
  parseEntries,
  PDF_REMEMBERED_ENTRIES_CHANGED,
  rememberedEntriesStorage,
  rememberedEntriesStore,
  remembersEntries,
  type RememberedEntries,
} from './pdf-remembered-entries';

export type PdfRememberedEntries = {
  /** What is offered on a field holding `holding`; undefined where nothing is offered on it. */
  readonly offered: (field: PageField, holding: string) => readonly string[] | undefined;
  /** Keeps a value the person left a field with, where it may be kept. */
  readonly remember: (field: PageField, value: string) => void;
};

function subscribe(changed: () => void): () => void {
  window.addEventListener(PREFERENCES_CHANGED_EVENT, changed);
  window.addEventListener(PDF_REMEMBERED_ENTRIES_CHANGED, changed);
  window.addEventListener('storage', changed);
  return () => {
    window.removeEventListener(PREFERENCES_CHANGED_EVENT, changed);
    window.removeEventListener(PDF_REMEMBERED_ENTRIES_CHANGED, changed);
    window.removeEventListener('storage', changed);
  };
}

type Switches = 'off' | 'on' | 'numbers';
const switches = (): Switches => {
  const prefs = readUserPreferences();
  if (prefs.pdfRememberEntries !== true) return 'off';
  return prefs.pdfRememberNumbers === true ? 'numbers' : 'on';
};
const offOnTheServer = (): Switches => 'off';

const NOTHING: RememberedEntries = {};

/** The person's remembered entries; `person` is their key, none where there is no person yet. */
export function usePdfRememberedEntries(person: string | null): PdfRememberedEntries {
  const store = useMemo(
    () => (person ? rememberedEntriesStore(rememberedEntriesStorage(), person) : null),
    [person],
  );
  const turned = useSyncExternalStore(subscribe, switches, offOnTheServer);
  // The text kept is the snapshot: the entries are parsed again only when it changes.
  const text = useSyncExternalStore(
    subscribe,
    () => (store && turned !== 'off' ? JSON.stringify(store.read()) : ''),
    () => '',
  );
  const entries = useMemo<RememberedEntries>(
    () => (text ? (parseEntries(text) ?? NOTHING) : NOTHING),
    [text],
  );

  const offered = useCallback(
    (field: PageField, holding: string) => {
      if (turned === 'off' || !remembersEntries(field)) return undefined;
      const values = offeredEntries(entries, field.name, holding);
      return values.length > 0 ? values : undefined;
    },
    [turned, entries],
  );
  const remember = useCallback(
    (field: PageField, value: string) => {
      if (store && turned !== 'off' && remembersEntries(field))
        store.keep(field.name, value, turned === 'numbers');
    },
    [store, turned],
  );
  return useMemo(() => ({ offered, remember }), [offered, remember]);
}
