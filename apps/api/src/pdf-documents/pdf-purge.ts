// Purging a PDF tab's earlier stored files (docs/specs/035-pdf-documents/redaction-and-protection.md "Writing it";
// docs/specs/006-document/blob-store.md "Holds and retention": Purging): once a protected file is the stored file,
// every file the tab held before it goes at once, its bytes and its holds, rather than waiting for its day. A blob
// another document or tab of the owner still names is that one's, and stays; so does a custom stamp's picture.
import type { BlobKey } from '@livedoc/document';
import { deleteUnnamedObjects } from '../blob-store/blob-retention';
import type { DocumentEnv } from '../types';
import {
  BROWSER_THUMBNAIL_TAB as OF_TAB,
  browserThumbnailKey,
  snapshotKeys,
} from '../db/snapshot-keys';

// A hold of the blob's owner other than this tab's own, standing at ?3 (now).
const HELD_ELSEWHERE = `(EXISTS (SELECT 1 FROM document_blobs h JOIN documents d ON d.id = h.document_id
                WHERE h.key = blobs.key AND d.owner_id = blobs.owner_id
                  AND NOT (h.document_id = ?1 AND h.tab_id = ?2)
                  AND (h.until IS NULL OR h.until > ?3))
            OR EXISTS (SELECT 1 FROM custom_stamps s
                WHERE s.owner_id = blobs.owner_id AND s.picture_key = blobs.key))`;

/**
 * Drops the picture a browser sent of the tab, and every snapshot drawn from it: the tab's file is now protected, and
 * its servers draw nothing of it (redaction-and-protection.md "Writing it"). A picture of another tab stays.
 */
export async function dropPdfBrowserThumbnail(
  images: R2Bucket,
  documentId: string,
  tabId: string,
): Promise<void> {
  const stored = await images.head(browserThumbnailKey(documentId));
  if (stored?.customMetadata?.[OF_TAB] === tabId) await images.delete(snapshotKeys(documentId));
}

/** The statement that drops the tab's previous versions, for the batch that replaces its stored file. */
export function purgePreviousStatement(env: DocumentEnv, tabId: string): D1PreparedStatement {
  return env.DOCUMENT_DB.prepare('DELETE FROM pdf_previous WHERE tab_id = ?').bind(tabId);
}

/**
 * Deletes the blobs of `earlier` (the tab's earlier stored files) that nothing else of the owner holds, and the
 * tab's holds of them; then the browser's thumbnail of the tab, drawn from a file anyone could read. Logs what went.
 */
export async function purgeEarlierFiles(
  env: DocumentEnv,
  { documentId, tabId }: { documentId: string; tabId: string },
  earlier: readonly BlobKey[],
  now: number,
): Promise<void> {
  const keys = JSON.stringify(earlier);
  try {
    const gone = await env.DB.prepare(
      `DELETE FROM blobs
        WHERE owner_id = (SELECT owner_id FROM documents WHERE id = ?1)
          AND key IN (SELECT value FROM json_each(?4)) AND NOT ${HELD_ELSEWHERE}
        RETURNING object`,
    )
      .bind(documentId, tabId, now, keys)
      .all<{ object: string }>();
    await env.DB.prepare(
      `DELETE FROM document_blobs
        WHERE document_id = ?1 AND tab_id = ?2 AND key IN (SELECT value FROM json_each(?3))`,
    )
      .bind(documentId, tabId, keys)
      .run();
    if (env.FILES)
      await deleteUnnamedObjects(
        env,
        env.FILES,
        gone.results.map((row) => row.object),
      );
    if (env.IMAGES) await dropPdfBrowserThumbnail(env.IMAGES, documentId, tabId);
    console.info(
      `[pdf] purged files=${gone.results.length} versions=${earlier.length} document=${documentId} tab=${tabId}`,
    );
  } catch (error) {
    console.error(`[pdf] purge-failed document=${documentId} tab=${tabId}`, error);
  }
}
