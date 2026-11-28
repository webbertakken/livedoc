// What a Dashboard slot is filled with when it is made new (docs/specs/026-plan/plan-tabs.md "Filling a slot"): a plan
// view an element of the dashboard itself, drawn in the slot; a new board a tab of its own, made as Start Planning
// makes a Board tab, which the slot then shows. A new spreadsheet is made and linked elsewhere
// (usePlanSpreadsheetStarts). Pure, so the hook (usePlanTabActions) only commits.
import { createShape, type Element, type Tab } from '@livedoc/document';
import { isPlanViewId, planViewSize } from '@livedoc/items';
import { planBoardPlacement } from '@/lib/plan-board-placement';
import { newTabSeed } from '@/lib/new-tab-seed';
import type { DashboardItem } from './dashboard-drop';

// Every board of `elements` drawing its cards Detailed (no card size kept): a Board tab's board fills the screen.
export function detailedBoards(elements: Element[]): Element[] {
  return elements.map((el) => {
    if (el.type !== 'shape' || el.shape !== 'plan-board' || !el.planBoard?.cardSize) return el;
    const { cardSize: _drop, ...setup } = el.planBoard;
    return { ...el, planBoard: setup };
  });
}

// A plan view for a slot: placed out of sight under the page (the slot draws it at its own size).
export function dashboardViewElement(view: string): Element {
  return {
    ...createShape('plan-view', 0, 0),
    ...(isPlanViewId(view) ? { planView: { view } } : {}),
    ...planViewSize(view),
  };
}

// A plan view's element, or a new board of its preset, named after it.
export function dashboardElement(
  item: Extract<DashboardItem, { kind: 'view' | 'board' }>,
): Element {
  if (item.kind === 'view') return dashboardViewElement(item.view);
  const placed = planBoardPlacement(item.preset, '');
  return { ...createShape('plan-board', 0, 0), ...placed };
}

// The name a new Board tab takes from its board's title.
function nameOf(el: Element): string {
  return (
    (el.type === 'shape' && el.shape === 'plan-board' && el.planBoard?.title.trim()) || 'Board'
  );
}

// A new board picked for a slot: a Board tab of its own, opening in Plan, named after its board, which draws its
// cards Detailed. Made once, outside any update (its ids are new each call).
export function newSlotTab(item: Extract<DashboardItem, { kind: 'board' }>): Tab {
  const el = dashboardElement(item);
  return {
    id: crypto.randomUUID(),
    name: nameOf(el),
    elements: detailedBoards([el]),
    defaultTextSize: 'sm',
    kind: item.kind,
    opensIn: 'plan',
  };
}

// `made` looking like the dashboard's tab it was made from (newTabSeed: theme, background, font, text size).
export function withLookOf(made: Tab, dashboard: Tab): Tab {
  return { ...made, ...newTabSeed(dashboard), id: made.id, name: made.name };
}
