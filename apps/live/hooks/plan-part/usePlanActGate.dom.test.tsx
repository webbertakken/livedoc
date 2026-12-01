// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlanState } from './plan-part-store';

const failNext = { value: false };

type Store = typeof import('./plan-part-store');
type Gate = typeof import('./usePlanActGate');
let store: Store;
let gate: Gate;

beforeEach(async () => {
  vi.resetModules();
  failNext.value = false;
  vi.doMock('@/components/plan/part/PlanPartHost', () => {
    if (failNext.value) {
      failNext.value = false;
      throw new Error('chunk');
    }
    return { PlanPartHost: () => null };
  });
  store = await import('./plan-part-store');
  gate = await import('./usePlanActGate');
});

const aState = () => ({}) as PlanState;

function render(documentId: string | null = 'doc-1', onFailed = vi.fn()) {
  const hook = renderHook(({ id }) => gate.usePlanActGate(id, onFailed), {
    initialProps: { id: documentId },
  });
  return { ...hook, onFailed };
}

describe('an act that needs the Plan part', () => {
  it('runs at once, in the same task, when the part is in', async () => {
    await store.requestPlanPart('doc-1', 'plan-tab');
    store.publishPlanState(aState());
    const { result } = render();
    const run = vi.fn();

    result.current.runWithPlan('add-tab', run);

    expect(run).toHaveBeenCalledTimes(1);
    expect(result.current.pending).toBeNull();
  });

  it('is pending until the part is in, then runs once; a second press meanwhile starts nothing', async () => {
    const { result } = render();
    const run = vi.fn();
    const second = vi.fn();

    act(() => result.current.runWithPlan('add-tab', run));
    expect(result.current.pending).toBe('add-tab');
    act(() => result.current.runWithPlan('add-tab', second));

    await act(async () => store.publishPlanState(aState()));

    expect(run).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
    expect(result.current.pending).toBeNull();
  });

  it('says so and ends the wait when the part fails to load, so the press can be tried again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    failNext.value = true;
    const { result, onFailed } = render();
    const run = vi.fn();

    await act(async () => {
      await expect(result.current.awaitPlan('add-tab')).resolves.toBe(false);
    });

    expect(run).not.toHaveBeenCalled();
    expect(onFailed).toHaveBeenCalledWith(gate.PLAN_PART_LOAD_FAILED);
    expect(result.current.pending).toBeNull();
  });

  it('drops the act when another document opened while it waited', async () => {
    const { result, rerender } = render('doc-1');
    let allowed: Promise<boolean> = Promise.resolve(true);
    act(() => {
      allowed = result.current.awaitPlan('template');
    });

    rerender({ id: 'doc-2' });
    await act(async () => store.publishPlanState(aState()));

    await expect(allowed).resolves.toBe(false);
  });

  it('runs nothing without a document', async () => {
    const { result } = render(null);

    await expect(result.current.awaitPlan('add-tab')).resolves.toBe(false);
  });
});
