'use client';

import { useState } from 'react';
import { lazyPart } from '@/lib/lazy-part';
import { useExplorer } from './ExplorerContext';
import { useExplorerDocumentsById } from './useDocumentEntryFor';
import type { PaneModel } from './usePaneModel';

const DocumentHistoryDialog = lazyPart('DocumentHistoryDialog', () =>
  import('@/components/panels/DocumentHistoryDialog').then((m) => m.DocumentHistoryDialog),
);

/** One document's own history (docs/specs/013-workspace/timeline.md §3.4), opened from a row's menu. Lives at the pane
 *  level rather than per row so only one is ever mounted, from the first one opened on: its code comes with it. */
export function PaneHistoryDialog({ pane }: { pane: PaneModel }) {
  const { ownerId } = useExplorer();
  // The dialog's header and summary read the document's row (whose it is, when made).
  const documentsById = useExplorerDocumentsById();
  const { historyFor } = pane;
  const [asked, setAsked] = useState(false);
  if (historyFor && !asked) setAsked(true);
  if (!ownerId || !asked) return null;
  return (
    <DocumentHistoryDialog
      open={historyFor !== null}
      onClose={pane.closeHistory}
      ownerId={ownerId}
      documentId={historyFor?.id ?? null}
      documentName={historyFor?.name ?? null}
      document={historyFor ? documentsById.get(historyFor.id) : undefined}
    />
  );
}
