// @vitest-environment jsdom

// docs/specs/013-workspace/explorer-designs.md "Moving": a drawn design moves the address alone, in the same frame;
// docs/specs/016-platform/stale-builds.md "Navigating while stale": once a newer build is live, a move loads the page.
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { load, live } = vi.hoisted(() => ({ load: vi.fn(), live: { newer: false } }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('../explorer-surface', () => ({ useExplorerSurface: () => 'app' }));
vi.mock('@/lib/stale-build-navigation', async (original) => {
  const real = await original<typeof import('@/lib/stale-build-navigation')>();
  return {
    ...real,
    browserNavigationDeps: () => ({
      ...real.browserNavigationDeps(),
      isStale: () => live.newer,
      load,
    }),
  };
});

import { forgetExplorerDesign, pickExplorerDesign } from './explorer-design';
import { useExplorerRouter } from './useExplorerRouter';

beforeEach(() => {
  live.newer = false;
  load.mockClear();
  forgetExplorerDesign();
  pickExplorerDesign('split');
  window.history.replaceState(null, '', '/explorer/inbox');
});

describe('useExplorerRouter in a drawn design', () => {
  it('moves the address in the same frame', () => {
    const { result } = renderHook(() => useExplorerRouter());
    result.current.push('/explorer/home');
    expect(window.location.pathname).toBe('/explorer/home');
    result.current.replace('/explorer/all');
    expect(window.location.pathname).toBe('/explorer/all');
    expect(load).not.toHaveBeenCalled();
  });

  it('loads the page once a newer build is live', async () => {
    live.newer = true;
    const { result } = renderHook(() => useExplorerRouter());
    result.current.push('/explorer/home');
    await vi.waitFor(() => expect(load).toHaveBeenCalledWith('/explorer/home', false));
    expect(window.location.pathname).toBe('/explorer/inbox');
  });
});
