// Restoring a PDF document's version of an earlier term (docs/specs/035-pdf-documents/version-history.md "Restoring a
// version"): the room asks its own replacement, on the write queue it is already on, naming the version; the PDF
// document's judge makes the version's file the stored file and its live changes the version's.
import { PdfLiveChanges } from '@livedoc/pdf-documents';
import type { VersionAuthor } from '../live-versions/version-authors';
import type { VersionWriteError } from '../live-versions/room-live-tab-versions';
import type { VersionRow } from '../live-versions/version-rows';
import type { LiveTabReplaced, RoomLiveTabs } from '../live-tabs/room-live-tabs';
import { storedUpdates } from '../live-tabs/live-tab-store';
import type { DocumentEnv } from '../types';
import { storedPdfTab } from './pdf-document-store';
import { PDF_LIVE_TAB } from './pdf-live-tab';
import { pdfRestoreOp } from './pdf-replacement';

/** What the replacement's refusal says to the restore's asker. */
function refusalOf(replaced: Extract<LiveTabReplaced, { ok: false }>): VersionWriteError {
  return replaced.refusal === 'blob_missing' ? 'blob_missing' : 'version_not_found';
}

/** Restores the version by a replacement; null once written, else why not. */
export async function restoreEarlierPdfVersion(
  env: DocumentEnv,
  tabs: Pick<RoomLiveTabs, 'replaceOnQueue'>,
  place: { documentId: string; tabId: string },
  version: Pick<VersionRow, 'id'>,
  by: VersionAuthor,
): Promise<VersionWriteError | null> {
  const { documentId, tabId } = place;
  const file = await storedPdfTab(env, documentId, tabId);
  if (!file) return 'version_not_found';
  const at = await PdfLiveChanges.fingerprint(
    PdfLiveChanges.load(await storedUpdates(env, PDF_LIVE_TAB, tabId)),
  );
  const replaced = await tabs.replaceOnQueue(
    { documentId, level: 'edit', adderKey: by.key, author: { name: by.name, color: by.color } },
    pdfRestoreOp({ tabId, from: file.blob, version: version.id, at }),
  );
  if (replaced.ok) return null;
  console.warn(
    `[pdf] version-restore-refused document=${documentId} tab=${tabId} name=${replaced.refusal}`,
  );
  return refusalOf(replaced);
}
