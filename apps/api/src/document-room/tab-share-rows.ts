// A document's own rows about its shared tabs (docs/specs/006-document/tab-document-many-to-many.md "Data model"):
// `tab_shares`, the OTHER documents holding a tab, and `share_outbox`, what this document still owes them.

import type { DocumentEnv } from '../types';

export type ShareKind = 'body' | 'join' | 'leave';

export async function holdersOf(env: DocumentEnv, tabId: string): Promise<string[]> {
  const { results } = await env.DOCUMENT_DB.prepare(
    'SELECT document_id FROM tab_shares WHERE tab_id = ? ORDER BY document_id',
  )
    .bind(tabId)
    .all<{ document_id: string }>();
  return results.map((r) => r.document_id);
}

export function addHolder(env: DocumentEnv, tabId: string, holder: string): D1PreparedStatement {
  return env.DOCUMENT_DB.prepare(
    'INSERT OR IGNORE INTO tab_shares (tab_id, document_id) VALUES (?, ?)',
  ).bind(tabId, holder);
}

// A holder dropped, with everything still owed to it about the tab, and to the others about its joining.
export function dropHolder(env: DocumentEnv, tabId: string, holder: string): D1PreparedStatement[] {
  return [
    env.DOCUMENT_DB.prepare('DELETE FROM tab_shares WHERE tab_id = ? AND document_id = ?').bind(
      tabId,
      holder,
    ),
    env.DOCUMENT_DB.prepare(
      'DELETE FROM share_outbox WHERE tab_id = ?1 AND (to_document = ?2 OR member = ?2)',
    ).bind(tabId, holder),
  ];
}

// One share_outbox key, re-keyed when it was already there, so a drain in flight keeps the newer one.
export function enqueue(
  env: DocumentEnv,
  kind: ShareKind,
  tabId: string,
  to: string,
  member = '',
): D1PreparedStatement[] {
  return [
    env.DOCUMENT_DB.prepare(
      'DELETE FROM share_outbox WHERE kind = ? AND tab_id = ? AND to_document = ? AND member = ?',
    ).bind(kind, tabId, to, member),
    env.DOCUMENT_DB.prepare(
      'INSERT INTO share_outbox (kind, tab_id, to_document, member) VALUES (?, ?, ?, ?)',
    ).bind(kind, tabId, to, member),
  ];
}
