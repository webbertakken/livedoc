// Whether the spreadsheet's formula bar shows (docs/specs/029-sheets/surface.md "Formula bar", D801): View › Show ›
// Formula Bar hides it and shows it again, kept for the person in their browser, as Google keeps it.
import { useSyncExternalStore } from 'react';
import { debugLog } from '@/lib/debug-log';
import { createListeners } from '@/lib/listeners';
import { readLocalStorageSafe, writeLocalStorageSafe } from '@/lib/local-storage-safe';

const KEY = 'livedoc:sheet-formula-bar';
const HIDDEN = 'hidden';

let shown: boolean | null = null;
const listeners = createListeners();

export function formulaBarShown(): boolean {
  shown ??= readLocalStorageSafe(KEY) !== HIDDEN;
  return shown;
}

export function toggleFormulaBar(): void {
  shown = !formulaBarShown();
  debugLog('[spreadsheet] formula bar', { shown });
  // A blocked write keeps the choice for this page only.
  writeLocalStorageSafe(KEY, shown ? 'shown' : HIDDEN);
  listeners.notify();
}

export function useFormulaBarShown(): boolean {
  return useSyncExternalStore(listeners.subscribe, formulaBarShown, () => true);
}

// For tests: forget the choice read so far.
export function resetFormulaBar(): void {
  shown = null;
}
