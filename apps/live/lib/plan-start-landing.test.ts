import { afterEach, describe, expect, it } from 'vitest';
import {
  PLAN_START_LANDING,
  clearPlanStartLandings,
  forgetPlanStartLanding,
  peekPlanStartLanding,
  setPlanStartLanding,
} from './plan-start-landing';

// docs/specs/026-plan/plan-mode.md "Start Planning lands where it was asked for": kept for the maker only, read once.
describe('plan start landing', () => {
  afterEach(clearPlanStartLandings);

  it('lands each add-menu choice on its Start Planning category', () => {
    expect(PLAN_START_LANDING).toEqual({
      board: 'boards',
      sheet: 'sheets',
      dashboard: 'dashboards',
    });
  });

  it('hands the landing to every reader of that tab until it is let go', () => {
    setPlanStartLanding('t1', 'sheets');
    expect(peekPlanStartLanding('t2')).toBeUndefined();
    expect(peekPlanStartLanding('t1')).toBe('sheets');
    expect(peekPlanStartLanding('t1')).toBe('sheets');
    forgetPlanStartLanding('t1');
    expect(peekPlanStartLanding('t1')).toBeUndefined();
  });

  it('keeps the latest landing asked for a tab', () => {
    setPlanStartLanding('t1', 'boards');
    setPlanStartLanding('t1', 'dashboards');
    expect(peekPlanStartLanding('t1')).toBe('dashboards');
  });
});
