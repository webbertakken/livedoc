// What a document says about its shared tabs (docs/specs/006-document/tab-document-many-to-many.md "Shared-tab
// notice" and "Who else can open a tab"), read from its room's own tab shares and the rows D1 holds of the others.

import type { SharedTabReach, SharedTabsSummary } from '@livedoc/api-schema';
import type { DocumentEnv } from '../types';
import { ofOneOwner, ownersOf, type DocumentOwners } from './tab-share-owners';

type SharedTab = { tab_id: string; tab_name: string; holder: string };

// The document's shared tabs, in its own tab order, with each other document of the same owner holding one. A pair
// left from before a change of owner is no share: it parts at the next send.
async function sharedTabs(
  env: DocumentEnv,
  documentId: string,
): Promise<{ shared: SharedTab[]; owners: DocumentOwners }> {
  const { results } = await env.DOCUMENT_DB.prepare(
    `SELECT s.tab_id, t.name AS tab_name, s.document_id AS holder
       FROM tab_shares s
       JOIN document_tabs dt ON dt.tab_id = s.tab_id
       JOIN tabs t ON t.id = s.tab_id
      WHERE dt.document_id = ?1 AND s.document_id <> ?1
      ORDER BY dt.order_index, s.document_id`,
  )
    .bind(documentId)
    .all<SharedTab>();
  if (results.length === 0) return { shared: [], owners: new Map() };
  const owners = await ownersOf(env, [documentId, ...results.map((r) => r.holder)]);
  return { shared: results.filter((r) => ofOneOwner(owners, documentId, r.holder)), owners };
}

const counted = (shared: readonly SharedTab[]): SharedTabsSummary => ({
  tabs: new Set(shared.map((s) => s.tab_id)).size,
  documents: new Set(shared.map((s) => s.holder)).size,
});

/** How many of the document's tabs other documents also hold, and how many documents. */
export async function sharedTabsSummary(
  env: DocumentEnv,
  documentId: string,
): Promise<SharedTabsSummary> {
  return counted((await sharedTabs(env, documentId)).shared);
}

type Openness = { id: string; team_name: string | null; link_tabs: string | null };

/**
 * The summary, with each place a tab can be opened by somebody other than the owner: another document in a team's
 * library, or one with a share link that opens the tab. It names those documents, so it is for the owner alone.
 */
export async function sharedTabsReach(
  env: DocumentEnv,
  documentId: string,
  now: number,
): Promise<SharedTabsSummary & { open: SharedTabReach[] }> {
  const { shared, owners } = await sharedTabs(env, documentId);
  if (shared.length === 0) return { ...counted(shared), open: [] };
  // A link for one tab of the document opens that tab alone; one in the Trash opens for nobody.
  const { results } = await env.DB.prepare(
    `SELECT d.id, t.name AS team_name,
            (SELECT json_group_array(COALESCE(l.tab_id, '')) FROM share_links l
              WHERE l.document_id = d.id AND (l.expires_at IS NULL OR l.expires_at > ?2)) AS link_tabs
       FROM documents d LEFT JOIN teams t ON t.id = d.team_id
      WHERE d.id IN (SELECT value FROM json_each(?1)) AND d.trashed_at IS NULL`,
  )
    .bind(JSON.stringify([...new Set(shared.map((s) => s.holder))]), now)
    .all<Openness>();
  const openness = new Map(results.map((r) => [r.id, r]));
  const open = shared.flatMap((s): SharedTabReach[] => {
    const there = openness.get(s.holder);
    if (!there) return [];
    const links = JSON.parse(there.link_tabs ?? '[]') as string[];
    const link = links.some((tab) => tab === '' || tab === s.tab_id);
    if (!link && there.team_name === null) return [];
    return [
      {
        tabId: s.tab_id,
        tabName: s.tab_name,
        documentId: s.holder,
        documentName: owners.get(s.holder)!.name,
        teamName: there.team_name,
        link,
      },
    ];
  });
  return { ...counted(shared), open };
}
