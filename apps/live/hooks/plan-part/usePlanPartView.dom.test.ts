// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ItemTypeCatalogue, ItemWrite } from '@livedoc/items';
import type { PlanState } from './plan-part-store';

vi.mock('@/components/plan/part/PlanPartHost', () => ({ PlanPartHost: () => null }));

type Store = typeof import('./plan-part-store');
type View = typeof import('./usePlanPartView');
let store: Store;
let view: View;

beforeEach(async () => {
  vi.resetModules();
  store = await import('./plan-part-store');
  view = await import('./usePlanPartView');
});

const catalogue = {
  version: 1,
  types: [{ id: 'task', name: 'Task', fields: [] }],
} as unknown as ItemTypeCatalogue;
const create = { kind: 'create', creates: [] } as unknown as ItemWrite;

function render(documentId: string | null = 'doc-1') {
  return renderHook(() =>
    view.usePlanPartView({ documentId, ownerId: 'owner', storedItemTypes: catalogue }),
  );
}

function aPart() {
  const state = {
    planItems: { write: vi.fn(async () => true), status: 'ready' },
    itemTypes: { saveType: vi.fn() },
    planPresence: {},
  };
  return { state, published: state as unknown as PlanState };
}

describe('the core’s view of Plan', () => {
  it('reads empty items and the stored card types while the part is out', () => {
    const { result } = render();

    expect(result.current.planItems.status).toBe('loading');
    expect(result.current.planItems.items.size).toBe(0);
    expect(result.current.planItems.ownerId).toBe('owner');
    expect(result.current.itemTypes.types.map((t) => t.id)).toEqual(['task']);
    expect(result.current.planPresence.presence.size).toBe(0);
  });

  it('reads the part’s own once it is in', async () => {
    const { result } = render();
    const { published } = aPart();

    await act(async () => {
      await store.requestPlanPart('doc-1', 'plan-tab');
      store.publishPlanState(published);
    });

    expect(result.current.planItems).toBe(published.planItems);
    expect(result.current.itemTypes).toBe(published.itemTypes);
    expect(result.current.planPresence).toBe(published.planPresence);
  });

  it('holds a write made while the part is out until it is in, then runs it there', async () => {
    const { result } = render();
    const { state, published } = aPart();

    const written = result.current.planItems.write(create);
    result.current.itemTypes.saveType({ id: 'bug' } as never);
    expect(state.planItems.write).not.toHaveBeenCalled();

    store.publishPlanState(published);

    await expect(written).resolves.toBe(true);
    expect(state.planItems.write).toHaveBeenCalledWith(create);
    await vi.waitFor(() => expect(state.itemTypes.saveType).toHaveBeenCalledWith({ id: 'bug' }));
  });

  it('writes nothing without a document', async () => {
    const { result } = render(null);

    await expect(result.current.planItems.write(create)).resolves.toBe(false);
  });
});
