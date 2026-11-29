// A live tab's revision (docs/specs/006-document/kinds-outside-the-canvas.md "The revision"): its row's revision plus
// every update the room has stored for it. Compaction and replacement add what they take out of the log to the tab's
// folded count, so the revision never goes back and costs no write per update.
import type { DocumentEnv, TabDTO } from '../types';
import type { LiveTabKind } from './live-tab-kind';
import { liveTabKindOfTab } from './live-tab-kinds';

/** The room's schema step: one folded count a live tab, going with its tab. */
export const LIVE_TAB_REVISION_STEP = `
CREATE TABLE IF NOT EXISTS live_tab_revisions (
  tab_id TEXT    PRIMARY KEY REFERENCES tabs (id) ON DELETE CASCADE,
  folded INTEGER NOT NULL
);
`;

/**
 * The statement that adds the log's updates, and `extra` beside them, to the tab's folded count. Placed in the
 * batch that empties the log, before the log's removal, so the count and the removal are one transaction.
 */
export function foldCountStatement(
  env: DocumentEnv,
  kind: LiveTabKind,
  tabId: string,
  extra: number,
): D1PreparedStatement {
  return env.DOCUMENT_DB.prepare(
    `INSERT INTO live_tab_revisions (tab_id, folded)
     VALUES (?1, (SELECT COUNT(*) FROM ${kind.tables.updates} WHERE tab_id = ?1) + ?2)
     ON CONFLICT (tab_id) DO UPDATE SET folded = folded + excluded.folded`,
  ).bind(tabId, extra);
}

/** The tab's revision as one row (`rev`): its row's revision, its folded count and its log's updates. */
export const revisionStatement = (env: DocumentEnv, kind: LiveTabKind, tabId: string) =>
  env.DOCUMENT_DB.prepare(
    `SELECT COALESCE((SELECT rev FROM tabs WHERE id = ?1), 0)
          + COALESCE((SELECT folded FROM live_tab_revisions WHERE tab_id = ?1), 0)
          + (SELECT COUNT(*) FROM ${kind.tables.updates} WHERE tab_id = ?1) AS rev`,
  ).bind(tabId);

/** The live tab's revision now. */
export async function liveTabRevision(
  env: DocumentEnv,
  kind: LiveTabKind,
  tabId: string,
): Promise<number> {
  const row = await revisionStatement(env, kind, tabId).first<{ rev: number }>();
  return row?.rev ?? 0;
}

/** The tab with its revision as readers see it: a live tab's live revision, any other tab's as stored. */
export async function withLiveRevision(env: DocumentEnv, tab: TabDTO): Promise<TabDTO> {
  const kind = liveTabKindOfTab(tab);
  if (!kind) return tab;
  return { ...tab, rev: await liveTabRevision(env, kind, tab.id) };
}
