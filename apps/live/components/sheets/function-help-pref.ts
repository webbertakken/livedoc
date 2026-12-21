// How the function help card shows while a formula is typed (docs/specs/029-sheets/surface.md "Formula bar"):
// Shift+F1 hides it and shows it again (D131), F1 or its chevron makes it compact and full again (D813); each kept for
// the person in their browser, apart from the other, as Google's hidden or collapsed card stays so.
import { browserChoice } from './browser-choice';

const shown = browserChoice('livedoc:sheet-function-help', ['shown', 'hidden'] as const, 'shown');
const size = browserChoice(
  'livedoc:sheet-function-help-size',
  ['full', 'compact'] as const,
  'full',
);

export const functionHelpHidden = (): boolean => shown.read() === 'hidden';

export function toggleFunctionHelp(): void {
  shown.set(functionHelpHidden() ? 'shown' : 'hidden');
}

export const functionHelpCompact = (): boolean => size.read() === 'compact';

export function toggleFunctionHelpSize(): void {
  size.set(functionHelpCompact() ? 'full' : 'compact');
}

// Hooks by their own names: the React Compiler caches a member call (`shown.use()`) as a value and skips it later.
const useShown = shown.use;
const useSize = size.use;
export const useFunctionHelpHidden = (): boolean => useShown() === 'hidden';
export const useFunctionHelpCompact = (): boolean => useSize() === 'compact';

// For tests: forget the choices read so far.
export function resetFunctionHelp(): void {
  shown.reset();
  size.reset();
}
