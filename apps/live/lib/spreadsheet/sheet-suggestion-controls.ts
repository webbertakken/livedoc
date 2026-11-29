// Tools › Suggestion Controls (docs/specs/029-sheets/settings.md "Suggestion controls"): the person's own switches,
// kept in their preferences (the account's, else this browser's) for every spreadsheet, each on until turned off, so
// only an off is stored.
import { useSyncExternalStore } from 'react';
import { debugLog } from '@/lib/debug-log';
import {
  PREFERENCES_CHANGED_EVENT,
  readUserPreferences,
  writeUserPreferences,
} from '@/lib/user-preferences';

export const SUGGESTION_CONTROLS = ['autocomplete', 'namedFunctionSuggestions'] as const;
export type SuggestionControl = (typeof SUGGESTION_CONTROLS)[number];
export type SheetSuggestionControls = Readonly<Record<SuggestionControl, boolean>>;

const ALL_ON: SheetSuggestionControls = { autocomplete: true, namedFunctionSuggestions: true };

export const SheetSuggestionControls = {
  /** The switches stored: an off is `false`; anything else, or nothing, is on. */
  parse: (raw: unknown): SheetSuggestionControls => {
    if (typeof raw !== 'object' || raw === null) return ALL_ON;
    const stored = raw as Record<string, unknown>;
    return {
      autocomplete: stored.autocomplete !== false,
      namedFunctionSuggestions: stored.namedFunctionSuggestions !== false,
    };
  },
  /** What is stored for `controls`: its offs only, or nothing with every switch on. */
  stored: (controls: SheetSuggestionControls): Partial<Record<SuggestionControl, false>> | null => {
    const offs = Object.fromEntries(
      SUGGESTION_CONTROLS.filter((key) => !controls[key]).map((key) => [key, false]),
    );
    return Object.keys(offs).length > 0 ? offs : null;
  },
} as const;

export const readSheetSuggestionControls = (): SheetSuggestionControls =>
  SheetSuggestionControls.parse(readUserPreferences().sheetSuggestionControls);

/** Turns one switch on or off on the freshest preferences, synced for `ownerId`. */
export function writeSheetSuggestionControl(
  key: SuggestionControl,
  on: boolean,
  ownerId: string | null,
): void {
  const { sheetSuggestionControls: was, ...prefs } = readUserPreferences();
  const stored = SheetSuggestionControls.stored({
    ...SheetSuggestionControls.parse(was),
    [key]: on,
  });
  writeUserPreferences(stored ? { ...prefs, sheetSuggestionControls: stored } : prefs, ownerId);
  debugLog('[sheet] suggestion control', { key, on });
}

const subscribe = (listener: () => void) => {
  window.addEventListener(PREFERENCES_CHANGED_EVENT, listener);
  window.addEventListener('storage', listener);
  return () => {
    window.removeEventListener(PREFERENCES_CHANGED_EVENT, listener);
    window.removeEventListener('storage', listener);
  };
};

// The snapshot is kept while the switches read the same, as useSyncExternalStore needs.
let snapshot: SheetSuggestionControls = ALL_ON;
const current = (): SheetSuggestionControls => {
  const next = readSheetSuggestionControls();
  if (SUGGESTION_CONTROLS.some((key) => next[key] !== snapshot[key])) snapshot = next;
  return snapshot;
};

/** The person's switches, read again whenever the preferences change, in this tab or another. */
export const useSheetSuggestionControls = (): SheetSuggestionControls =>
  useSyncExternalStore(subscribe, current, () => ALL_ON);
