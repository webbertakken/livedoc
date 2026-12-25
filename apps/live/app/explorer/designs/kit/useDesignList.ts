'use client';

// The list a drawn design shows (docs/specs/013-workspace/explorer-designs.md): the place's folders and documents after
// the lens and the origin switch, whatever kind of place it is. The landing is every document the person can open.
import { useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import type { Folder } from '@/lib/api-client';
import { useExplorer } from '../../ExplorerContext';
import { isLensSet, narrowRows } from '../../lens/pane-lens';
import { teamFolderPath } from '../../routes';
import type { PaneDocument } from '../../views';
import { useExplorerRouter } from '../useExplorerRouter';
import { countOrigins, ofOrigin, useOrigin, type Origin, type OriginCounts } from './origin';

/** A folder as a design lists it: the person's own, with its actions, or a team's. */
export type ListedFolder = {
  id: string;
  name: string;
  /** Documents and folders directly in it. */
  count: number;
  /** Its latest documents, for a picture of what it holds. */
  latest: readonly PaneDocument[];
  open: () => void;
  teamId: string | null;
  /** The person's own folder: what its menu acts on. */
  own: Folder | null;
};

export type DesignList = {
  /** The place lists documents; the others draw a pane of their own. */
  lists: boolean;
  folders: readonly ListedFolder[];
  documents: PaneDocument[];
  /** Before the origin switch, after the lens: what the switch counts. */
  counts: OriginCounts;
  origin: Origin;
  /** The lens narrows the list. */
  narrowed: boolean;
  /** Nothing in the place at all, before the switch and the lens. */
  bare: boolean;
  /** The team folder shown, when the place is a team. */
  teamFolderId: string | null;
  /** The page with the team's members and settings, asked for in the address. */
  teamPage: boolean;
};

const LISTING = new Set([
  'home',
  'recent',
  'all',
  'folder',
  'search',
  'favourites',
  'offline',
  'shared',
  'team',
]);
const LATEST_IN_FOLDER = 3;
export const TEAM_PAGE_PARAM = 'page';
export const TEAM_PAGE_VALUE = 'team';

/** The team folder shown, which the address names; none at a team's root or anywhere else. */
export function useTeamFolderId(): string | null {
  const { selected } = useExplorer();
  const search = useSearchParams();
  return selected.kind === 'team' ? (search?.get('folder') ?? null) : null;
}

export function useDesignList(): DesignList {
  const {
    selected,
    everything,
    paneContent,
    prefs,
    ownerId,
    lens,
    teamDocuments,
    teamFolders,
    childrenByParent,
    documentsByFolder,
    folderById,
    go,
  } = useExplorer();
  const router = useExplorerRouter();
  const origin = useOrigin();
  const search = useSearchParams();
  const teamFolderId = useTeamFolderId();
  const viewerId = ownerId ?? '';
  const teamPage = selected.kind === 'team' && search?.get(TEAM_PAGE_PARAM) === TEAM_PAGE_VALUE;
  const lists = LISTING.has(selected.kind) && !teamPage;
  const narrowed = lens.view !== null && isLensSet(lens.parsed.lens);

  const base = useMemo<{ documents: PaneDocument[]; bare: boolean }>(() => {
    if (selected.kind === 'home' || selected.kind === 'recent') {
      const hidden = new Set(prefs.recentExcludedIds ?? []);
      const rows = everything.filter((d) => !hidden.has(d.id));
      return {
        documents: narrowed ? narrowRows(rows, lens.parsed.lens, viewerId, lens.now) : rows,
        bare: rows.length === 0,
      };
    }
    if (selected.kind === 'team') {
      const rows = teamDocuments
        .filter((d) => d.team.id === selected.id)
        .sort((a, b) => b.savedAt - a.savedAt);
      const here = narrowed ? rows : rows.filter((d) => d.folderId === teamFolderId);
      return {
        documents: narrowed ? narrowRows(here, lens.parsed.lens, viewerId, lens.now) : here,
        bare: rows.length === 0,
      };
    }
    return {
      documents: paneContent.documents,
      bare: paneContent.documents.length === 0 && !narrowed,
    };
  }, [
    selected,
    everything,
    prefs.recentExcludedIds,
    narrowed,
    lens,
    viewerId,
    teamDocuments,
    teamFolderId,
    paneContent,
  ]);

  const folders = useMemo<ListedFolder[]>(() => {
    if (narrowed) return [];
    if (selected.kind === 'team') {
      const inFolder = (id: string) => teamDocuments.filter((d) => d.folderId === id);
      return teamFolders
        .filter((f) => f.teamId === selected.id && f.parentId === teamFolderId)
        .map((f) => {
          const docs = inFolder(f.id).sort((a, b) => b.savedAt - a.savedAt);
          return {
            id: f.id,
            name: f.name,
            count: docs.length + teamFolders.filter((k) => k.parentId === f.id).length,
            latest: docs.slice(0, LATEST_IN_FOLDER),
            open: () => router.push(teamFolderPath(f.teamId, f.id)),
            teamId: f.teamId,
            own: null,
          };
        });
    }
    return paneContent.folders.map((f) => {
      const docs = documentsByFolder.get(f.id) ?? [];
      return {
        id: f.id,
        name: f.name,
        count: docs.length + (childrenByParent.get(f.id)?.length ?? 0),
        latest: docs.slice(0, LATEST_IN_FOLDER),
        open: () => go({ kind: 'folder', id: f.id }),
        teamId: null,
        own: folderById.get(f.id) ?? null,
      };
    });
  }, [
    narrowed,
    selected,
    teamFolders,
    teamDocuments,
    teamFolderId,
    paneContent.folders,
    documentsByFolder,
    childrenByParent,
    folderById,
    go,
    router,
  ]);

  const counts = useMemo(() => countOrigins(base.documents, viewerId), [base.documents, viewerId]);
  const documents = useMemo(
    () => ofOrigin(base.documents, origin, viewerId),
    [base.documents, origin, viewerId],
  );
  return {
    lists,
    folders,
    documents,
    counts,
    origin,
    narrowed,
    bare: base.bare && folders.length === 0,
    teamFolderId,
    teamPage,
  };
}
