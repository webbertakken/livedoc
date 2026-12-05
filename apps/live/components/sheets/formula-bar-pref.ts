// Whether the spreadsheet's formula bar shows (docs/specs/029-sheets/surface.md "Formula bar", D801): View › Show ›
// Formula Bar hides it and shows it again, kept for the person in their browser, as Google keeps it.
import { debugLog } from '@/lib/debug-log';
import { browserChoice } from './browser-choice';

const choice = browserChoice('livedoc:sheet-formula-bar', ['shown', 'hidden'] as const, 'shown');

export const formulaBarShown = (): boolean => choice.read() === 'shown';

export function toggleFormulaBar(): void {
  const shown = !formulaBarShown();
  debugLog('[spreadsheet] formula bar', { shown });
  choice.set(shown ? 'shown' : 'hidden');
}

// A hook by its own name: the React Compiler caches a member call (`choice.use()`) as a value and skips it later.
const useChoice = choice.use;
export const useFormulaBarShown = (): boolean => useChoice() === 'shown';

// For tests: forget the choice read so far.
export const resetFormulaBar = (): void => choice.reset();
