// Why a move between This Browser and the cloud stopped, and what it says (docs/specs/006-document/offline-mode.md):
// light, so the editor and its menus can name a failure without the conversions' code, which loads only when one runs
// (./offline-convert, ./offline-sync).
import { ApiError } from '@/lib/api/core';
import { LocalBlobRefused } from '@/lib/blob-store/local-blob-store';
import {
  isPdfSyncRefusal,
  LOCAL_STORE_COPY,
  PDF_SYNC_REFUSAL_COPY,
} from '@/lib/pdf-document/pdf-this-browser-copy';

// Why a sync stopped with the local copy kept: it changed during every upload, or the cloud copy
// came up short of its cards or sheets.
export class OfflineSyncIncompleteError extends Error {
  readonly reason: 'kept_changing' | 'stores_short';
  constructor(reason: 'kept_changing' | 'stores_short') {
    super(`offline sync incomplete: ${reason}`);
    this.reason = reason;
    this.name = 'OfflineSyncIncompleteError';
  }
}

// Toast copy for a failed Sync Document, shared by the Explorer menus (via
// useOfflineConversion) and the Share dialog's offline gate. A 413 is the
// hard per-tab size cap (usually a large embedded image whose gallery
// upload failed, leaving the data URI in the tab JSON): retrying won't
// help, so it must not read as a connection problem.
// A sync from inside the editor that found this browser's last save still going after
// SYNC_SAVE_WAIT_MS (app/document/[id]/useSyncInPlace.ts): refused rather than racing it.
export class SyncStillSavingError extends Error {
  constructor() {
    super('Still saving this document. Try again in a moment.');
    this.name = 'SyncStillSavingError';
  }
}

// A sync stopped by its own checks (./offline-sync) names what happened: the local copy is kept
// either way, and a retry is the fix.
export function syncFailureMessage(e: unknown): string {
  if (e instanceof SyncStillSavingError) return e.message;
  // A PDF's own refusals, by name (docs/specs/035-pdf-documents/live-editing-and-storage.md "Errors in This Browser").
  const code = e instanceof ApiError ? e.code : null;
  if (isPdfSyncRefusal(code)) return PDF_SYNC_REFUSAL_COPY[code];
  if (e instanceof OfflineSyncIncompleteError)
    return e.reason === 'kept_changing'
      ? 'This document kept changing while syncing. Your copy is safe: try again soon.'
      : 'The cloud copy was missing cards or sheets, so yours was kept. Try again.';
  return e instanceof ApiError && e.status === 413
    ? 'Too large to sync, usually a big image on a tab. Shrink it and try again.'
    : 'Could not sync this document. Check your connection and try again.';
}

// What a failed Take Offline says: the document stays on the server either way. A browser that will not keep a
// PDF's bytes is named (docs/specs/035-pdf-documents/live-editing-and-storage.md "Errors in This Browser").
export function takeOfflineFailureMessage(e: unknown): string {
  if (e instanceof SyncStillSavingError) return e.message;
  if (e instanceof LocalBlobRefused) return LOCAL_STORE_COPY[e.code];
  return 'Couldn’t take this offline. It stays safe on the server.';
}
