// Whether the formula result preview shows while a formula is typed (docs/specs/029-sheets/grid-and-editing.md
// "Formulas", D816): F9 hides it and shows it again, kept for the person in their browser, shown at first.
import { browserChoice } from './browser-choice';

const choice = browserChoice(
  'livedoc:sheet-formula-preview',
  ['shown', 'hidden'] as const,
  'shown',
);

export const formulaPreviewHidden = (): boolean => choice.read() === 'hidden';

export function toggleFormulaPreview(): void {
  choice.set(formulaPreviewHidden() ? 'shown' : 'hidden');
}

// A hook by its own name: the React Compiler caches a member call (`choice.use()`) as a value and skips it later.
const useChoice = choice.use;
export const useFormulaPreviewHidden = (): boolean => useChoice() === 'hidden';

// For tests: forget the choice read so far.
export const resetFormulaPreview = (): void => choice.reset();
