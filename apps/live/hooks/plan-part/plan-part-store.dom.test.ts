// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const Host = () => null;
const load = vi.fn();
const failNext = { value: false };

type Store = typeof import('./plan-part-store');
type PlanState = import('./plan-part-store').PlanState;
// The store never looks inside the state it holds.
const aState = (): PlanState => ({}) as PlanState;
let store: Store;

beforeEach(async () => {
  vi.resetModules();
  load.mockClear();
  failNext.value = false;
  vi.doMock('@/components/plan/part/PlanPartHost', () => {
    load();
    if (failNext.value) {
      failNext.value = false;
      throw new Error('chunk');
    }
    return { PlanPartHost: Host };
  });
  store = await import('./plan-part-store');
});

describe('the Plan part’s store', () => {
  it('loads the host once, however often it is requested', async () => {
    await Promise.all([
      store.requestPlanPart('doc-1', 'plan-tab'),
      store.requestPlanPart('doc-1', 'plan-content'),
    ]);
    await store.requestPlanPart('doc-1', 'plan-tab');

    expect(load).toHaveBeenCalledTimes(1);
  });

  it('mounts the host only for the document that wants it', async () => {
    await store.requestPlanPart('doc-1', 'plan-tab');

    expect(renderHook(() => store.usePlanPartHost('doc-1')).result.current).toBe(Host);
    expect(renderHook(() => store.usePlanPartHost('doc-2')).result.current).toBeNull();
    expect(renderHook(() => store.usePlanPartHost(null)).result.current).toBeNull();
  });

  it('answers a waiting act once the host publishes its state', async () => {
    const waited = store.whenPlanPart('doc-1', 'add-plan-tab');
    const state = aState();

    store.publishPlanState(state);

    await expect(waited).resolves.toBe(state);
  });

  it('answers at once when the state is already in', async () => {
    await store.requestPlanPart('doc-1', 'plan-tab');
    const state = aState();
    store.publishPlanState(state);

    await expect(store.whenPlanPart('doc-1', 'delete-tab')).resolves.toBe(state);
  });

  it('starts another document afresh', async () => {
    await store.requestPlanPart('doc-1', 'plan-tab');
    store.publishPlanState(aState());

    await store.requestPlanPart('doc-2', 'plan-content');

    expect(renderHook(() => store.usePlanState()).result.current).toBeNull();
  });

  it('reads no state until the host publishes, and none after it unmounts', async () => {
    const { result, rerender } = renderHook(() => store.usePlanState());
    expect(result.current).toBeNull();

    const state = aState();
    store.publishPlanState(state);
    rerender();
    expect(result.current).toBe(state);

    store.publishPlanState(null);
    rerender();
    expect(result.current).toBeNull();
  });

  it('tries a failed load again on the next request', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    failNext.value = true;

    await expect(store.requestPlanPart('doc-1', 'plan-tab')).rejects.toThrow();
    await store.requestPlanPart('doc-1', 'plan-tab');

    expect(load).toHaveBeenCalledTimes(2);
    expect(error).toHaveBeenCalledWith(
      '[plan-part] load failed',
      expect.objectContaining({ why: 'plan-tab' }),
    );
    error.mockRestore();
  });
});

describe('one field of the Plan part’s state', () => {
  it('re-renders its reader only when that field changes', async () => {
    const forms = {};
    let renders = 0;
    const { result } = renderHook(() => {
      renders += 1;
      return store.usePlanStateField('forms');
    });
    expect(result.current).toBeNull();

    await act(async () => store.publishPlanState({ forms, plan: {} } as unknown as PlanState));
    const afterIn = renders;
    await act(async () => store.publishPlanState({ forms, plan: {} } as unknown as PlanState));

    expect(result.current).toBe(forms);
    expect(renders).toBe(afterIn);
  });
});

describe('an act of the Plan part', () => {
  it('runs once the part is in, and at once after', async () => {
    const run = vi.fn();
    const state = aState();
    store.withPlanPart('doc-1', 'start-form', run);
    expect(run).not.toHaveBeenCalled();

    store.publishPlanState(state);
    await vi.waitFor(() => expect(run).toHaveBeenCalledWith(state));

    store.withPlanPart('doc-1', 'start-form', run);
    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(2));
  });

  it('runs nothing without a document', async () => {
    const run = vi.fn();
    store.withPlanPart(null, 'start-form', run);
    store.publishPlanState(aState());
    await Promise.resolve();

    expect(run).not.toHaveBeenCalled();
  });
});

describe('waiting for the Plan part', () => {
  it('fails when the part fails to load, for that document only', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    failNext.value = true;

    await expect(store.whenPlanPart('doc-1', 'add-tab')).rejects.toThrow();
    error.mockRestore();
  });

  it('answers only the acts waiting for the document the part is in for', async () => {
    const other = vi.fn();
    void store.whenPlanPart('doc-1', 'add-tab').then(other);
    await store.requestPlanPart('doc-2', 'plan-tab');

    store.publishPlanState(aState());
    await Promise.resolve();

    expect(other).not.toHaveBeenCalled();
  });
});
