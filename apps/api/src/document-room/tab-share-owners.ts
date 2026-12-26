// A shared tab stays in step only between documents of one owner (docs/specs/006-document/tab-document-many-to-many.md
// "One owner"). A document can change hands while it holds one, so the owners are read from D1 at both doors: before
// anything is sent (drainShares) and before anything is taken in (receiveShares). Whoever finds a holder that is
// somebody else's parts from it: the pair goes, what was owed goes unsent, and the document's owner is told.
//
// A write that changes the owner of documents has their rooms run the same step at once (room-share-client.ts).

import { recordSharedTabParted } from '../timeline';
import type { DocumentEnv } from '../types';
import { dropHolder, enqueue } from './tab-share-rows';

type Owned = { id: string; owner_id: string; name: string };
export type DocumentOwners = ReadonlyMap<string, Owned>;

// A document missing from the answer has no row: purged, or on its way out.
export async function ownersOf(env: DocumentEnv, ids: readonly string[]): Promise<DocumentOwners> {
  const { results } = await env.DB.prepare(
    'SELECT id, owner_id, name FROM documents WHERE id IN (SELECT value FROM json_each(?))',
  )
    .bind(JSON.stringify([...new Set(ids)]))
    .all<Owned>();
  return new Map(results.map((r) => [r.id, r]));
}

/** Both documents are there, and one person owns them. */
export function ofOneOwner(owners: DocumentOwners, a: string, b: string): boolean {
  const owner = owners.get(a)?.owner_id;
  return owner !== undefined && owner === owners.get(b)?.owner_id;
}

type Pair = { tabId: string; tabName: string | null; holder: string };

// Every (tab, holder) this document would still send to.
async function pairs(env: DocumentEnv): Promise<Pair[]> {
  const { results } = await env.DOCUMENT_DB.prepare(
    `SELECT p.tab_id AS tabId, p.holder AS holder, t.name AS tabName
       FROM (SELECT tab_id, document_id AS holder FROM tab_shares
             UNION SELECT tab_id, to_document FROM share_outbox WHERE kind <> 'leave') p
       LEFT JOIN tabs t ON t.id = p.tab_id
      ORDER BY p.tab_id, p.holder`,
  ).all<Pair>();
  return results;
}

/**
 * Part from every holder that is somebody else's; each is told this document left, by the next drain. Throws when the
 * owners cannot be read, so its caller sends nothing.
 */
export async function partFromOtherOwners(env: DocumentEnv, documentId: string): Promise<void> {
  const held = await pairs(env);
  if (held.length === 0) return;
  const owners = await ownersOf(env, [documentId, ...held.map((p) => p.holder)]);
  // A holder without a row is not somebody else's: sent to, it answers `gone`.
  const others = held.filter(
    (p) => owners.has(p.holder) && !ofOneOwner(owners, documentId, p.holder),
  );
  await part(env, documentId, owners, others, true);
}

/** Part from the one holder a message came from, for the tab it was about, when this document lists it. */
export async function partFromSender(
  env: DocumentEnv,
  documentId: string,
  owners: DocumentOwners,
  sender: string,
  tabId: string,
): Promise<void> {
  const listed = (await pairs(env)).filter((p) => p.tabId === tabId && p.holder === sender);
  await part(env, documentId, owners, listed, false);
}

async function part(
  env: DocumentEnv,
  documentId: string,
  owners: DocumentOwners,
  parted: readonly Pair[],
  tellThem: boolean,
): Promise<void> {
  if (parted.length === 0) return;
  await env.DOCUMENT_DB.batch(
    parted.flatMap((p) => [
      ...dropHolder(env, p.tabId, p.holder),
      ...(tellThem ? enqueue(env, 'leave', p.tabId, p.holder) : []),
    ]),
  );
  for (const p of parted) {
    console.info(`[tab-shares] parted id=${documentId} tab=${p.tabId} holder=${p.holder}`);
  }
  const document = owners.get(documentId);
  if (!document) return;
  const tabs = new Map(parted.map((p) => [p.tabId, p.tabName]));
  for (const [id, name] of tabs) {
    if (name === null) continue;
    await recordSharedTabParted(
      env,
      { id: documentId, name: document.name, ownerId: document.owner_id },
      { id, name },
    );
  }
}
