// @vitest-environment jsdom
import { useEffect, type ReactNode } from 'react';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));

import { takeHistoryTraversal } from '@/components/primitives/windowed-list/history-traversal';
import { StaleBuildBoot } from './StaleBuildBoot';

// docs/specs/013-workspace/explorer-structure.md "Back": React draws what a Back brings between two listeners, so the
// Back is known before the router, whose effect runs after the boot's, hears of it.
afterEach(cleanup);

describe('StaleBuildBoot', () => {
  it('knows of a Back before the router draws it', () => {
    const known: boolean[] = [];
    function Router({ children }: { children: ReactNode }) {
      useEffect(() => {
        const onPop = () => known.push(takeHistoryTraversal('/explorer/folder?id=a'));
        window.addEventListener('popstate', onPop);
        return () => window.removeEventListener('popstate', onPop);
      }, []);
      return children;
    }
    render(
      <Router>
        <StaleBuildBoot />
      </Router>,
    );
    window.history.replaceState(null, '', '/explorer/folder?id=a');
    window.dispatchEvent(new PopStateEvent('popstate'));
    expect(known).toEqual([true]);
  });
});
