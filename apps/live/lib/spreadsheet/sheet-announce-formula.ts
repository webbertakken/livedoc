// Announce formula on cell focus (docs/specs/029-sheets/settings.md "Accessibility settings", D575): the person's own,
// kept as screen reader support is, off until turned on, and heard only while screen reader support is on.
import { useSyncExternalStore } from 'react';
import { readScreenReaderSupport, subscribePreferences } from '@/lib/office/screen-reader-support';
import { readUserPreferences, writeUserPreferences } from '@/lib/user-preferences';

/** What the active cell adds after its value when it holds a formula, before the formula as typed. */
export const FORMULA_SAID = ', formula ';

export const readAnnounceFormula = (): boolean =>
  readUserPreferences().sheetAnnounceFormula === true;

/** Keeps the setting, with the account where signed in, else this browser. */
export function writeAnnounceFormula(on: boolean, ownerId: string | null): void {
  const { sheetAnnounceFormula: _was, ...rest } = readUserPreferences();
  writeUserPreferences(on ? { ...rest, sheetAnnounceFormula: true } : rest, ownerId);
}

const heard = (): boolean => readScreenReaderSupport() && readAnnounceFormula();
const notOnTheServer = (): boolean => false;

/** Whether the active cell's formula is said: screen reader support and the setting both on. */
export const useFormulaAnnounced = (): boolean =>
  useSyncExternalStore(subscribePreferences, heard, notOnTheServer);

/** The setting itself, read again whenever the preferences change. */
export const useAnnounceFormula = (): boolean =>
  useSyncExternalStore(subscribePreferences, readAnnounceFormula, notOnTheServer);
