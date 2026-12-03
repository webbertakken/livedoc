'use client';

// Highlight fields (docs/specs/035-pdf-documents/fields.md "Filling"): one person's setting, kept with their
// preferences as Dark pages is, so it follows the account, and read live from every place that flips it: Tools >
// Fill in, ⇧L on the pages, Settings. Missing is on. It shows wherever fields take values.
import { useCallback, useMemo, useState, useSyncExternalStore, type KeyboardEvent } from 'react';
import { debugLog } from '@/lib/debug-log';
import type { OfficeActions } from '@/lib/office/office-catalogue';
import { track } from '@/lib/telemetry';
import {
  PREFERENCES_CHANGED_EVENT,
  readUserPreferences,
  writeUserPreferences,
} from '@/lib/user-preferences';
import { FILL_IN_HIGHLIGHT_FIELDS } from './pdf-menus';
import { PDF_TOOL_KEYS } from './pdf-shortcuts';
import { PDF_CHOICE_NOT_SAVED_COPY } from './usePdfDarkPages';

function subscribe(changed: () => void): () => void {
  window.addEventListener(PREFERENCES_CHANGED_EVENT, changed);
  window.addEventListener('storage', changed);
  return () => {
    window.removeEventListener(PREFERENCES_CHANGED_EVENT, changed);
    window.removeEventListener('storage', changed);
  };
}
const stored = (): boolean | undefined => readUserPreferences().pdfHighlightFields;
const notOnTheServer = (): undefined => undefined;

export function usePdfFieldHighlight({
  ownerId,
  filling,
  onProblem,
}: {
  // The person: their preferences sync to their account, or to this browser.
  ownerId: string | null;
  // Whether fields take values now.
  filling: boolean;
  // What the title row says when the choice could not be kept.
  onProblem: (problem: string) => void;
}) {
  const kept = useSyncExternalStore(subscribe, stored, notOnTheServer);
  // A choice that could not be kept still applies while this PDF is open.
  const [unkept, setUnkept] = useState<boolean | null>(null);
  const chosen = (unkept ?? kept) !== false;

  const flip = useCallback(() => {
    const on = !chosen;
    // Counted before it is kept, as every setting's flip is.
    track('Pdf', 'Toggled', on ? 'FieldHighlightOn' : 'FieldHighlightOff');
    debugLog(`[pdf] fields-highlight on=${on ? 'yes' : 'no'}`);
    writeUserPreferences({ ...readUserPreferences(), pdfHighlightFields: on }, ownerId);
    if (stored() === on) return setUnkept(null);
    setUnkept(on);
    onProblem(PDF_CHOICE_NOT_SAVED_COPY);
  }, [chosen, ownerId, onProblem]);

  const actions: OfficeActions = useMemo(
    () => (filling ? { [FILL_IN_HIGHLIGHT_FIELDS]: { run: flip, checked: chosen } } : {}),
    [filling, flip, chosen],
  );

  /** ⇧L on the pages (keyboard-shortcuts.md "Fields"): true where it was taken. */
  const onKey = (event: KeyboardEvent<HTMLElement>): boolean => {
    if (!filling || !event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return false;
    if (event.key.toLowerCase() !== PDF_TOOL_KEYS.highlightFields) return false;
    event.preventDefault();
    flip();
    return true;
  };

  return { on: filling && chosen, actions, onKey };
}
