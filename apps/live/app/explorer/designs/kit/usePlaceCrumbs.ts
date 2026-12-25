'use client';

// The way to the place shown (docs/specs/013-workspace/explorer-designs.md): the steps above it, each openable, and
// its own name. A team's folders are steps like any other.
import { useMemo } from 'react';
import { useExplorer } from '../../ExplorerContext';
import { VIEW_TITLES } from '../../view-titles';
import { useOpenTeamFolder } from '../useOpenTeamFolder';
import type { DesignList } from './useDesignList';

export type Crumb = { name: string; open: () => void };

export function usePlaceCrumbs(list: Pick<DesignList, 'teamFolderId' | 'narrowed'>): {
  title: string;
  crumbs: Crumb[];
} {
  const { selected, paneTitle, paneCrumbs, teams, teamFolders, go } = useExplorer();
  const openTeamFolder = useOpenTeamFolder();
  return useMemo(() => {
    if (selected.kind === 'home') return { title: 'Everything', crumbs: [] };
    if (selected.kind === 'team') {
      const team = teams.find((t) => t.id === selected.id);
      const chain = [];
      const seen = new Set<string>();
      for (let f = teamFolders.find((x) => x.id === list.teamFolderId); f && !seen.has(f.id);) {
        seen.add(f.id);
        chain.unshift(f);
        const parentId: string | null = f.parentId;
        f = teamFolders.find((x) => x.id === parentId);
      }
      const root = {
        name: team?.name ?? 'Team',
        open: () => go({ kind: 'team', id: selected.id }),
      };
      if (chain.length === 0) return { title: root.name, crumbs: [] };
      return {
        title: chain.at(-1)!.name,
        crumbs: [
          root,
          ...chain.slice(0, -1).map((f) => ({
            name: f.name,
            open: () => openTeamFolder(selected.id, f.id),
          })),
        ],
      };
    }
    if (selected.kind === 'folder')
      return {
        title: paneTitle,
        crumbs: paneCrumbs.slice(0, -1).map((c) => ({ name: c.name, open: () => c.onClick?.() })),
      };
    if (selected.kind === 'recent') return { title: VIEW_TITLES.recent, crumbs: [] };
    return { title: paneTitle, crumbs: [] };
  }, [selected, paneTitle, paneCrumbs, teams, teamFolders, list.teamFolderId, go, openTeamFolder]);
}
