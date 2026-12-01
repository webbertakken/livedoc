import { describe, expect, it } from 'vitest';
import { samePlanState } from './PlanPartHost';

describe('samePlanState', () => {
  it('holds two states with the same value in every field the same', () => {
    expect(samePlanState({}, {})).toBe(true);
  });

  it('tells a state with a field the other lacks apart', () => {
    const wider = { extra: 1 };
    expect(samePlanState({}, wider)).toBe(false);
  });
});
