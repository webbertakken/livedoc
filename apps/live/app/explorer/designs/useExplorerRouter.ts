'use client';

import { useMemo } from 'react';
import { useAppNavigation } from '@/hooks/navigation/useAppNavigation';
import { browserNavigationDeps, navigateTo } from '@/lib/stale-build-navigation';
import { useExplorerDesign } from './explorer-design';

export type ExplorerRouter = { push: (href: string) => void; replace: (href: string) => void };

// Classic draws the route's page, so it moves with the router, which fetches that page. A drawn design draws the whole
// surface from the state, so it only moves the address (docs/specs/013-workspace/explorer-designs.md "Moving"): the
// router follows it (usePathname, useSearchParams) and nothing waits for the network. Once a newer build is live a move
// loads the page instead, as every move of the app does (docs/specs/016-platform/stale-builds.md).
const move = (href: string, replace: boolean) =>
  void navigateTo(href, replace, {
    ...browserNavigationDeps(),
    navigateClient: (url) =>
      replace
        ? window.history.replaceState(null, '', url)
        : window.history.pushState(null, '', url),
  });
const ADDRESS_ONLY: ExplorerRouter = {
  push: (href) => move(href, false),
  replace: (href) => move(href, true),
};

export function useExplorerRouter(): ExplorerRouter {
  const router = useAppNavigation();
  const design = useExplorerDesign();
  return useMemo(() => (design === 'classic' ? router : ADDRESS_ONLY), [design, router]);
}
