// Where Start Planning lands on a Plan start made from the add menu (docs/specs/026-plan/plan-mode.md "Start Planning
// lands where it was asked for"): Board on Boards, Sheet on Spreadsheets, Dashboard on Dashboards. The maker's alone:
// kept in memory, never stored or synced, and let go once the start that reads it is on screen.
export type PlanStartLanding = 'boards' | 'sheets' | 'dashboards';
export type PlanTabChoice = 'board' | 'sheet' | 'dashboard';

export const PLAN_START_LANDING: Readonly<Record<PlanTabChoice, PlanStartLanding>> = {
  board: 'boards',
  sheet: 'sheets',
  dashboard: 'dashboards',
};

const landings = new Map<string, PlanStartLanding>();

export function setPlanStartLanding(tabId: string, landing: PlanStartLanding): void {
  landings.set(tabId, landing);
}

/**
 * The landing asked for `tabId`, left in place: a render may read it and be thrown away (React renders again, and
 * reads it again), so reading takes nothing. The start lets go of it once it is on screen (`forgetPlanStartLanding`).
 */
export function peekPlanStartLanding(tabId: string): PlanStartLanding | undefined {
  return landings.get(tabId);
}

/** Lets go of `tabId`'s landing, so a later opening of the same tab lands on Recommended. */
export function forgetPlanStartLanding(tabId: string): void {
  landings.delete(tabId);
}

/** For tests. */
export function clearPlanStartLandings(): void {
  landings.clear();
}
