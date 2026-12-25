'use client';

// Where a document lives, in words and as a way there (docs/specs/013-workspace/explorer-designs.md).
import { useCallback, useMemo } from 'react';
import { isInThisBrowser } from '@/lib/document-space';
import { useExplorer } from '../../ExplorerContext';
import { teamFolderPath } from '../../routes';
import { SIDEBAR_LABELS } from '../../sidebar/sidebar-structure';
import type { PaneDocument } from '../../views';
import { useExplorerRouter } from '../useExplorerRouter';

export type Place = {
  /** Every step from the space down: "Product", "Specs". */
  path: readonly string[];
  /** The steps in one line. */
  label: string;
  open: () => void;
};

export function usePlaceOf(): (doc: PaneDocument) => Place {
  const { folderById, teamFolders, go } = useExplorer();
  const router = useExplorerRouter();
  const teamPaths = useMemo(() => new Map(teamFolders.map((f) => [f.id, f.path])), [teamFolders]);
  return useCallback(
    (doc) => {
      const place = (path: string[], open: () => void): Place => ({
        path,
        label: path.join(' / '),
        open,
      });
      if (doc.shared) {
        const from = doc.shared.ownerName;
        return place([from ? `Shared by ${from}` : 'Shared with you'], () =>
          go({ kind: 'shared' }),
        );
      }
      if (doc.team) {
        const { id, name } = doc.team;
        const folder = doc.folderId ? teamPaths.get(doc.folderId) : undefined;
        return place([name, ...(folder ? folder.split(' / ') : [])], () =>
          router.push(teamFolderPath(id, doc.folderId ?? null)),
        );
      }
      if (doc.folderId === null) {
        return isInThisBrowser(doc)
          ? place(['This Browser'], () => go({ kind: 'offline' }))
          : place([SIDEBAR_LABELS.myDocuments], () => go({ kind: 'all' }));
      }
      const path: string[] = [];
      const seen = new Set<string>();
      for (let f = folderById.get(doc.folderId); f && !seen.has(f.id);) {
        seen.add(f.id);
        path.unshift(f.name);
        f = f.parentId ? folderById.get(f.parentId) : undefined;
      }
      const folderId = doc.folderId;
      return place(path.length > 0 ? path : [SIDEBAR_LABELS.myDocuments], () =>
        go({ kind: 'folder', id: folderId }),
      );
    },
    [folderById, teamPaths, go, router],
  );
}
