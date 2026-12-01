import { describe, expect, it } from 'vitest';
import type { PlanState } from './usePlanPart';
import { samePlanState } from './PlanPartHost';

// Only each field's identity counts, never what is inside it.
const fields = { planItems: {}, itemTypes: {}, planPresence: {} };
const state = (over: Partial<Record<keyof PlanState, object>> = {}) =>
  ({ ...fields, ...over }) as unknown as PlanState;

describe('samePlanState', () => {
  it('holds two states with the same value in every field the same', () => {
    expect(samePlanState(state(), state())).toBe(true);
  });

  it('tells a state whose field changed identity apart', () => {
    expect(samePlanState(state(), state({ planItems: {} }))).toBe(false);
  });

  it('tells a state with a field the other lacks apart', () => {
    const wider = { ...state(), extra: 1 } as PlanState;
    expect(samePlanState(state(), wider)).toBe(false);
  });
});
