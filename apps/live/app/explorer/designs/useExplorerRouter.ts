'use client';

import { useAppNavigation } from '@/hooks/navigation/useAppNavigation';
import { useMemo } from 'react';
import { useExplorerDesign } from './explorer-design';

export type ExplorerRouter = { push: (href: string) => void; replace: (href: string) => void };

// Classic draws the route's page, so it moves with the router, which fetches that page. A drawn design draws the whole
// surface from the state, so it only moves the address (docs/specs/013-workspace/explorer-designs.md "Moving"): the
// router follows it (usePathname, useSearchParams) and nothing waits for the network.
const ADDRESS_ONLY: ExplorerRouter = {
  push: (href) => window.history.pushState(null, '', href),
  replace: (href) => window.history.replaceState(null, '', href),
};

export function useExplorerRouter(): ExplorerRouter {
  const router = useAppNavigation();
  const design = useExplorerDesign();
  return useMemo(() => (design === 'classic' ? router : ADDRESS_ONLY), [design, router]);
}
