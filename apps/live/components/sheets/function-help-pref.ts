// Whether the function help card shows while a formula is typed (docs/specs/029-sheets/surface.md "Formula bar",
// D131): F1 hides it and shows it again, kept for the person in their browser, as Google's collapsed card stays so.
import { browserChoice } from './browser-choice';

const choice = browserChoice('livedoc:sheet-function-help', ['shown', 'hidden'] as const, 'shown');

export const functionHelpHidden = (): boolean => choice.read() === 'hidden';

export function toggleFunctionHelp(): void {
  choice.set(functionHelpHidden() ? 'shown' : 'hidden');
}

export const useFunctionHelpHidden = (): boolean => choice.use() === 'hidden';

// For tests: forget the choice read so far.
export const resetFunctionHelp = (): void => choice.reset();
