import { describe, expect, it } from 'vitest';
import { canMoveByHand, movedByHand } from './pdf-field-hand-order';

// building-fields.md "Tab order and calculation order": By hand.
describe('a field moved by hand', () => {
  const places = [{ name: 'a' }, { name: 'r' }, { name: 'b' }, { name: 'r' }];

  it('moves its places before the field above it, gathered in their own order', () => {
    expect(movedByHand(places, 'b', 'up')).toEqual(['a#0', 'b#0', 'r#0', 'r#1']);
    expect(movedByHand(places, 'r', 'up')).toEqual(['r#0', 'r#1', 'a#0', 'b#0']);
  });

  it('moves them after the field below it', () => {
    expect(movedByHand(places, 'a', 'down')).toEqual(['r#0', 'r#1', 'a#0', 'b#0']);
  });

  it('moves none past its page’s first or last field, nor a field not on it', () => {
    expect(canMoveByHand(places, 'a', 'up')).toBe(false);
    expect(canMoveByHand(places, 'b', 'down')).toBe(false);
    expect(movedByHand(places, 'gone', 'up')).toBeNull();
    expect(canMoveByHand(places, 'r', 'down')).toBe(true);
  });
});
