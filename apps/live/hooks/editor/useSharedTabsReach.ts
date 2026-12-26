'use client';

// Where somebody else can open a tab of this document (docs/specs/006-document/tab-document-many-to-many.md "Who else
// can open a tab"), read each time the Share dialog or the visibility legend opens: a link made or a team joined since
// the document was opened counts. What was read stays while it reads again; a failed read says nothing, and the api
// client reports it.
import { useEffect, useState } from 'react';
import type { SharedTabReach } from '@livedoc/api-schema';
import { apiSharedTabs } from '@/lib/api-client';
import { debugLog } from '@/lib/debug-log';

/** The document whose tabs to ask about, as the person reading it. */
export type ReachOf = { ownerId: string; documentId: string };

const NONE: readonly SharedTabReach[] = [];

export function useSharedTabsReach(of: ReachOf | null, open: boolean): readonly SharedTabReach[] {
  const ownerId = of?.ownerId ?? null;
  const documentId = of?.documentId ?? null;
  const [read, setRead] = useState<{ documentId: string; reach: readonly SharedTabReach[] } | null>(
    null,
  );
  useEffect(() => {
    if (!open || ownerId === null || documentId === null) return;
    const left = new AbortController();
    apiSharedTabs(ownerId, documentId, left.signal)
      .then((summary) => {
        if (!left.signal.aborted) setRead({ documentId, reach: summary?.open ?? NONE });
      })
      .catch((error: unknown) => {
        if (!left.signal.aborted) debugLog('[shared-tabs] reach-read-failed', error);
      });
    return () => left.abort();
  }, [open, ownerId, documentId]);
  return read !== null && read.documentId === documentId ? read.reach : NONE;
}
