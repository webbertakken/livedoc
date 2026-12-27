// What the PDF room's tests share: a blob stored for an owner, a room over the PDF tab kind that records what it tells,
// a document with one PDF tab, and how a refusal reaches its sender.
import '../test-pdf-engine';
import { blobKeyOf, type BlobKey } from '@livedoc/document';
import { RoomLiveTabs } from '../live-tabs/room-live-tabs';
import { handleBlobStoreRoutes } from '../routes/blob-store-routes';
import { handleDocuments } from '../routes/documents';
import { makeTestRouteContext } from '../routes/test-route-context';
import type { SqliteD1 } from '../test-sqlite-d1';
import { PDF_LIVE_TAB } from './pdf-live-tab';

type Env = SqliteD1['env'];

/** Stores `bytes` for `owner` through the blob store's door; answers their key. */
export async function storeBlob(env: Env, bytes: Uint8Array<ArrayBuffer>, owner = 'ada') {
  const key = await blobKeyOf(bytes);
  await handleBlobStoreRoutes(
    makeTestRouteContext('PUT', `/api/files/${key}`, {
      env,
      owner,
      rawBody: bytes as unknown as string,
      headers: { 'Content-Length': String(bytes.byteLength) },
    }),
  );
  return key;
}

/** A room over the live tab kind, sequencing at once, with what it tells each sender and everyone. */
export function pdfRoom(env: Env, kind = PDF_LIVE_TAB) {
  const told: unknown[] = [];
  const everyone: { from: string; op: unknown }[] = [];
  const tabs = new RoomLiveTabs(kind, {
    env,
    enqueue: (step) => step(),
    sequence: (from, op) => everyone.push({ from, op }),
    sendTo: (_ws, payload) => void told.push(payload),
    position: () => ({ epoch: 'e', seq: 0 }),
  });
  return { tabs, told, everyone };
}

/** Someone in the room at a level, on document `D`. */
export const inRoom = (level: 'edit' | 'participate' | 'view') => ({
  ws: {} as WebSocket,
  presenceId: 'p1',
  documentId: 'D',
  level,
  adderKey: null,
});

/** What the sender alone is told of a refused replacement. */
export const refusedBy = (name: string) => ({
  kind: 'op',
  from: 'system',
  op: { kind: 'pdf-refused', tabId: 't1', name, replacement: true },
});

/**
 * Document `D` (or `id`), Ada's, with the PDF tab `t1` on `blob` and a text document `t2` (another document's tabs
 * named after it); answers the response's status.
 */
export async function makePdfDocument(
  env: Env,
  blob: BlobKey,
  size: number,
  id = 'D',
): Promise<number> {
  const tab = (name: string) => (id === 'D' ? name : `${id}-${name}`);
  const made = await handleDocuments(
    makeTestRouteContext('POST', '/api/documents', {
      env,
      owner: 'ada',
      body: {
        id,
        name: 'Contract',
        tabs: [
          { id: tab('t1'), name: 'Contract', kind: 'pdf', elements: [], blob, size },
          { id: tab('t2'), name: 'Notes', kind: 'text-document', elements: [] },
        ],
      },
    }),
  );
  return made.status;
}
