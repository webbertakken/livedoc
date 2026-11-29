import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  checkFocusRings,
  formatFocusRingViolations,
} from '@livedoc/tailwind-config/focus-ring-guard';

// Every control shows its focus ring (docs/specs/004-interface-design/office-shell.md): Tailwind 4's outline-none
// sets the outline style a variant's width reads, so a ring beside it needs its own style.
describe('marketing focus rings', () => {
  it('styles every focus ring a class list gives beside outline-none', () => {
    const root = fileURLToPath(new URL('.', import.meta.url));
    expect(formatFocusRingViolations(checkFocusRings({ root }))).toBe('');
  });
});
