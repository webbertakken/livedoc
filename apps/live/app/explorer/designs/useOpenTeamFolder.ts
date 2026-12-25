'use client';

import { useCallback } from 'react';
import { assignAppLocation } from '@/lib/app-location';
import { useExplorer } from '../ExplorerContext';
import { teamFolderPath } from '../routes';
import { useExplorerDesign } from './explorer-design';
import { useExplorerRouter } from './useExplorerRouter';

/**
 * Opens a team at one of its folders. Classic's team page reads the folder as it mounts, so it takes a full load; a
 * drawn design reads it from the address (docs/specs/013-workspace/explorer-designs.md "Moving").
 */
export function useOpenTeamFolder(): (teamId: string, folderId: string) => void {
  const { setMobileNavOpen } = useExplorer();
  const classic = useExplorerDesign() === 'classic';
  const router = useExplorerRouter();
  return useCallback(
    (teamId, folderId) => {
      const href = teamFolderPath(teamId, folderId);
      if (classic) {
        assignAppLocation(href);
        return;
      }
      router.push(href);
      setMobileNavOpen(false);
    },
    [classic, router, setMobileNavOpen],
  );
}
