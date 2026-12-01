import type { BackgroundPattern } from '@livedoc/document';
import type { UserPreferences } from './user-preferences';

// Draw mode's pattern (docs/specs/007-editor/editor-modes.md "One look"): the person's own Plain,
// Dots or Grid, as they last chose it in Draw mode, never stored on a tab. Grid until chosen.
export const DRAW_PATTERNS = [
  'blank',
  'grid',
  'graph',
] as const satisfies readonly BackgroundPattern[];
export type DrawPattern = (typeof DRAW_PATTERNS)[number];
const DEFAULT_DRAW_PATTERN: DrawPattern = 'graph';

export function readDrawPattern(prefs: UserPreferences): DrawPattern {
  const stored = prefs.drawPattern;
  return DRAW_PATTERNS.find((p) => p === stored) ?? DEFAULT_DRAW_PATTERN;
}

export function withDrawPattern(prefs: UserPreferences, pattern: DrawPattern): UserPreferences {
  return { ...prefs, drawPattern: pattern };
}
