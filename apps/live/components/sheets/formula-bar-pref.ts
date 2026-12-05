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

export const useFormulaBarShown = (): boolean => choice.use() === 'shown';

// For tests: forget the choice read so far.
export const resetFormulaBar = (): void => choice.reset();
