// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

// useIconCatalogs: active, it loads the catalogues and re-renders when they land; inactive (a consumer always mounted
// but only now and then showing catalogue data), it neither loads nor listens.
const registry = vi.hoisted(() => {
  let loaded = false;
  const listeners = new Set<() => void>();
  return {
    ensureIconCatalogs: vi.fn(async () => {}),
    isIconCatalogsLoaded: () => loaded,
    subscribeIconCatalogs: (l: () => void) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    land: () => {
      loaded = true;
      for (const l of listeners) l();
    },
  };
});
vi.mock('@/lib/icon-registry', () => registry);

const { useIconCatalogs } = await import('./useIconCatalogs');

describe('useIconCatalogs', () => {
  it('inactive, neither loads nor re-renders when the catalogues land; active, does both', () => {
    let renders = 0;
    const { result, rerender } = renderHook(
      ({ active }: { active: boolean }) => {
        renders += 1;
        return useIconCatalogs(active);
      },
      { initialProps: { active: false } },
    );
    expect(registry.ensureIconCatalogs).not.toHaveBeenCalled();
    const before = renders;
    act(() => registry.land());
    expect(renders).toBe(before);
    expect(result.current).toBe(false);
    rerender({ active: true });
    expect(registry.ensureIconCatalogs).toHaveBeenCalledTimes(1);
    expect(result.current).toBe(true);
  });
});
