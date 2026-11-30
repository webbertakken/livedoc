// Screen reader support (docs/specs/034-text-documents/tools.md "Accessibility settings", docs/specs/029-sheets/
// settings.md "Accessibility settings"): the person's one setting for every kind that has it, and the words the switch
// says. Kept in their preferences, missing === off.
import { useSyncExternalStore } from 'react';
import {
  PREFERENCES_CHANGED_EVENT,
  readUserPreferences,
  writeUserPreferences,
} from '@/lib/user-preferences';

/** What the live region says as the switch turns (Google's words). */
export const SCREEN_READER_ENABLED = 'Screen reader support enabled';
export const SCREEN_READER_DISABLED = 'Screen reader support disabled';

/** The dialog's sentence in place of Google's braille and magnifier switches (director, 2026-11-27). */
export const NATIVE_SUPPORT_SENTENCE =
  'Braille displays and screen magnifiers follow LiveDoc’s text directly; nothing to turn on.';

export const readScreenReaderSupport = (): boolean =>
  readUserPreferences().screenReaderSupport === true;

/** Keeps the setting, with the account where signed in, else this browser. */
export function writeScreenReaderSupport(on: boolean, ownerId: string | null): void {
  const { screenReaderSupport: _was, ...rest } = readUserPreferences();
  writeUserPreferences(on ? { ...rest, screenReaderSupport: true } : rest, ownerId);
}

/** Calls `changed` whenever the preferences may have changed, in this tab or another. */
export function subscribePreferences(changed: () => void): () => void {
  window.addEventListener(PREFERENCES_CHANGED_EVENT, changed);
  window.addEventListener('storage', changed);
  return () => {
    window.removeEventListener(PREFERENCES_CHANGED_EVENT, changed);
    window.removeEventListener('storage', changed);
  };
}
const notOnTheServer = (): boolean => false;

/** The setting as it is now, read again whenever the preferences change. */
export const useScreenReaderSupport = (): boolean =>
  useSyncExternalStore(subscribePreferences, readScreenReaderSupport, notOnTheServer);
