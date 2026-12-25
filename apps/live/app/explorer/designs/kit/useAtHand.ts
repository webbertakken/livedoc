'use client';

import { useMemo } from 'react';
import { useExplorer } from '../../ExplorerContext';
import { useExplorerDocumentsById } from '../../useDocumentEntryFor';
import type { PaneDocument } from '../../views';
import { useDesignData } from './DesignData';

/** The documents used most, then most lately (docs/specs/013-workspace/explorer-designs.md "One list, not three"), as
 *  the Explorer lists them; one it has not loaded waits. Null while the read is under way. */
export function useAtHand(count: number): PaneDocument[] | null {
  const { status, atHand } = useDesignData();
  const { loading } = useExplorer();
  const byId = useExplorerDocumentsById();
  return useMemo(
    () =>
      status === 'loading' || loading
        ? null
        : atHand.flatMap((item) => byId.get(item.documentId) ?? []).slice(0, count),
    [status, loading, atHand, byId, count],
  );
}
