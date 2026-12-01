import { describe, expect, it } from 'vitest';
import { readDrawPattern, withDrawPattern } from './draw-pattern';
import type { UserPreferences } from './user-preferences';

// Draw mode's pattern is the person's own (docs/specs/007-editor/editor-modes.md "One look"):
// Plain, Dots or Grid as last chosen in Draw mode, synced, Grid until chosen.
describe('readDrawPattern', () => {
  it('is Grid until chosen', () => {
    expect(readDrawPattern({})).toBe('graph');
  });

  it('reads each of Plain, Dots and Grid back', () => {
    for (const pattern of ['blank', 'grid', 'graph'] as const) {
      expect(readDrawPattern(withDrawPattern({}, pattern))).toBe(pattern);
    }
  });

  it('reads a pattern the dock does not offer, or a malformed one, as Grid', () => {
    expect(readDrawPattern({ drawPattern: 'isometric' } as unknown as UserPreferences)).toBe(
      'graph',
    );
    expect(readDrawPattern({ drawPattern: 3 } as unknown as UserPreferences)).toBe('graph');
  });

  it('keeps every other preference when one is chosen', () => {
    const prefs: UserPreferences = { whiteboardDockPosition: 'bottom' };
    expect(withDrawPattern(prefs, 'blank')).toEqual({
      whiteboardDockPosition: 'bottom',
      drawPattern: 'blank',
    });
  });
});
