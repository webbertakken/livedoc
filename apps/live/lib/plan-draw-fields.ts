// What a Plan board, card or view drawn on the canvas takes (docs/specs/026-plan/plan-mode.md "The palette"): handed
// to buildDrawnBoxed by the canvas's drawing, so the draw path every other element shares carries none of Plan's code.
import type { Tab } from '@livedoc/document';
import {
  freshBoardSetup,
  isPlanViewId,
  newItemId,
  planBoardHeightFor,
  planBoardWidthFor,
  planViewSize,
} from '@livedoc/items';
import { statusColumnsOf } from '@/hooks/plan/usePlanStatusNames';
import { boardTitleForTab } from '@/lib/tab-named-plan';
import type { BoxedDrawIntent } from '@/lib/draw-commit';

export type PlanDraw = {
  /** A tapped-in board's own size: wide enough for its columns, taller while it has none. Null for anything else. */
  tapSize: (intent: BoxedDrawIntent) => { width: number; height: number } | null;
  /** The Plan fields the element lands with: a board's preset, a card's new item, a view's view and tapped size. */
  fields: (intent: BoxedDrawIntent, isTap: boolean, activeTab: Tab) => Record<string, unknown>;
};

// A board placed on a tab is named after it (docs/specs/026-plan/plan-board.md "The board set-up").
function namedForTab<T extends { title: string }>(setup: T, tabName: string | undefined): T {
  return { ...setup, title: boardTitleForTab(tabName, setup.title) };
}

export const PLAN_DRAW: PlanDraw = {
  tapSize: (intent) => {
    if (intent.type !== 'shape' || intent.kind !== 'plan-board') return null;
    const setup = freshBoardSetup(intent.plan);
    return { width: planBoardWidthFor(setup), height: planBoardHeightFor(setup) };
  },
  fields: (intent, isTap, activeTab) => {
    if (intent.type !== 'shape') return {};
    // A Plan board takes its tile's preset; a column named as a status the tab's boards already have takes that
    // status: one name, one status (docs/specs/026-plan/plan-board.md "The board set-up").
    if (intent.kind === 'plan-board')
      return {
        planBoard: namedForTab(
          freshBoardSetup(intent.plan, Math.random, statusColumnsOf(activeTab.elements)),
          activeTab.name,
        ),
      };
    // A Plan card names a new item, which the editor makes in the item store as the card lands.
    if (intent.kind === 'plan-card') return { planCard: { itemId: newItemId() } };
    // A plan view takes its tile's view (docs/specs/026-plan/plan-views.md), tapped in at that view's size.
    if (intent.kind === 'plan-view')
      return {
        ...(isPlanViewId(intent.plan) ? { planView: { view: intent.plan } } : {}),
        ...(isTap ? planViewSize(intent.plan) : {}),
      };
    return {};
  },
};
