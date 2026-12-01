import { describe, expect, it } from 'vitest';
import type { Tab } from '@livedoc/document';
import { buildDrawnBoxed } from './draw-commit';
import { PLAN_DRAW } from './plan-draw-fields';

const tab = { id: 't', name: 'Tab 1', elements: [] } as unknown as Tab;
const tap = (intent: Parameters<typeof buildDrawnBoxed>[0], plan = PLAN_DRAW) =>
  buildDrawnBoxed(intent, 100, 100, 100, 100, null, tab, false, plan) as unknown as Record<
    string,
    unknown
  > & { width: number; height: number };

describe('a Plan element drawn on the canvas', () => {
  it('lands a tapped board at its own size, with its preset', () => {
    const board = tap({ type: 'shape', kind: 'plan-board', plan: 'kanban' });

    expect(board.planBoard).toBeDefined();
    expect(PLAN_DRAW.tapSize({ type: 'shape', kind: 'plan-board', plan: 'kanban' })).toEqual({
      width: board.width,
      height: board.height,
    });
  });

  it('gives a card a new item, and a view its view', () => {
    expect(tap({ type: 'shape', kind: 'plan-card' }).planCard).toEqual({
      itemId: expect.any(String),
    });
    expect(tap({ type: 'shape', kind: 'plan-view', plan: 'metric:count' }).planView).toEqual({
      view: 'metric:count',
    });
  });

  it('takes nothing of Plan for any other element', () => {
    expect(PLAN_DRAW.tapSize({ type: 'sticky' })).toBeNull();
    expect(PLAN_DRAW.fields({ type: 'sticky' }, true, tab)).toEqual({});
  });
});
