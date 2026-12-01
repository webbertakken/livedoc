import { SyncStillSavingError } from '@/lib/offline/sync-failures';
import { dismissLocalMove } from '@/lib/offline/local-move-dismissal';
import { offlineListDocuments } from '@/lib/offline/offline-store';
import { handTemplatePick, readTemplatePick } from '@/lib/placement-defaults/template-pick-handoff';
import { track } from '@/lib/telemetry';
import { debugLog } from '@/lib/debug-log';
import { useLatest } from '@/hooks/ui/useLatest';
import { SYNC_SAVE_WAIT_MS } from './useSyncInPlace';

const SAVE_POLL_MS = 100;

// Take Offline on the open document, with no reload (docs/specs/006-document/offline-mode.md "Taking offline in
// place"), for the Explorer panel's item menu once its confirmation is answered. Waits for the pending save, closes
// the room so the server delete never reaches this editor as a deletion, then takes the document offline. The
// offline index announces the move, which the badge and every later save follow on their own; a failure opens the
// room again and the document stays on the server.
export function useTakeOfflineInPlace(deps: {
  documentId: string | null;
  ownerId: string;
  hasUnsavedChanges: () => boolean;
  setDocumentServerStored: (stored: boolean) => void;
  refreshDocumentList: (ownerId: string) => void;
}): () => Promise<void> {
  const latest = useLatest(deps);
  return async () => {
    const { documentId, ownerId, hasUnsavedChanges } = latest.current;
    // Never as the placeholder an early open runs under.
    if (!documentId || ownerId === 'self') return;
    const deadline = Date.now() + SYNC_SAVE_WAIT_MS;
    while (hasUnsavedChanges()) {
      if (Date.now() > deadline) throw new SyncStillSavingError();
      await new Promise((r) => setTimeout(r, SAVE_POLL_MS));
    }
    // Take Offline's code loads only when someone takes a document offline.
    const { takeCloudOffline } = await import('@/lib/offline/offline-convert');
    latest.current.setDocumentServerStored(false);
    try {
      await takeCloudOffline(documentId, ownerId, null);
    } catch (e) {
      latest.current.setDocumentServerStored(true);
      throw e;
    }
    // A template picked now has no server folder to go to.
    if (readTemplatePick()?.documentId === documentId) handTemplatePick(null);
    // The move prompt after signing in never offers it back (local-move-dismissal.ts).
    await offlineListDocuments().then(
      (kept) => dismissLocalMove(ownerId, kept.length),
      () => {},
    );
    latest.current.refreshDocumentList(ownerId);
    debugLog('[offline] taken offline in place');
    track('Document', 'Moved', 'TakenOffline');
  };
}
