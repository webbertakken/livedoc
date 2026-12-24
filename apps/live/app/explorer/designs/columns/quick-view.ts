'use client';

// What the quick view shows (docs/specs/013-workspace/explorer-designs.md "Columns"): the documents touched last, by
// the person, their agents or anyone, then the ones used most of all the rest, so no document stands there twice.
import { useMemo } from 'react';
import { useExplorer } from '../../ExplorerContext';
import type { PaneDocument } from '../../views';
import { useDesignData } from '../kit/DesignData';
import type { DesignList } from '../kit/useDesignList';

export type Touched = { document: PaneDocument; at: number };

export function useQuickView(
  list: DesignList,
  recents: number,
  used: number,
): { recent: Touched[]; mostUsed: PaneDocument[]; loading: boolean } {
  const { loading } = useExplorer();
  const { status, withinReach } = useDesignData();
  return useMemo(() => {
    const uses = new Map(withinReach.map((item) => [item.documentId, item]));
    // Opening a document touches it too, though it changes nothing.
    const touched = list.documents
      .map((document) => ({
        document,
        at: Math.max(document.savedAt, uses.get(document.id)?.lastUsedAt ?? 0),
      }))
      .sort((a, b) => b.at - a.at);
    const recent = touched.slice(0, recents);
    const shown = new Set(recent.map((r) => r.document.id));
    const mostUsed = touched
      .filter((r) => !shown.has(r.document.id) && (uses.get(r.document.id)?.useDays ?? 0) > 0)
      .sort(
        (a, b) =>
          uses.get(b.document.id)!.useDays - uses.get(a.document.id)!.useDays || b.at - a.at,
      )
      .slice(0, used)
      .map((r) => r.document);
    return { recent, mostUsed, loading: loading || status === 'loading' };
  }, [list.documents, withinReach, recents, used, loading, status]);
}
