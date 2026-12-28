'use client';

import { useSearchParams } from 'next/navigation';
import { useExplorer } from './ExplorerContext';

export const TEAM_PAGE_PARAM = 'page';
export const TEAM_PAGE_VALUE = 'team';

/** What the address says of the team shown: its open folder, and whether its own page is asked for. */
export function useTeamPlace(): {
  /** None at a team's root, or anywhere else. */
  teamFolderId: string | null;
  /** The page with the team's members and settings. */
  teamPage: boolean;
} {
  const { selected } = useExplorer();
  const search = useSearchParams();
  const inTeam = selected.kind === 'team';
  return {
    teamFolderId: inTeam ? (search?.get('folder') ?? null) : null,
    teamPage: inTeam && search?.get(TEAM_PAGE_PARAM) === TEAM_PAGE_VALUE,
  };
}
