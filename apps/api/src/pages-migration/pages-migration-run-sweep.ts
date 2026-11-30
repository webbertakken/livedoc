// The Pages migration's run and way back, their sweeps (docs/specs/034-text-documents/migration.md "The run", "The way
// back"): off unless the Worker variable `PAGES_MIGRATION` is `run` or `restore`. A run asks each document's room for
// its seed, makes each article's text document as the owner and reads it back, then has the room land its half; each
// outcome goes to D1's `pages_migration_runs`. A failure after a text document was made removes what this try made
// (purged, so a retry's keyed id is free). The way back puts each migrated document back in its room and sends its
// text documents to the Trash (D673).
import { trashDocument } from '../db';
import { purgeDocuments } from '../db/trash';
import { documentRoom } from '../document-room/document-client';
import { ownerRouteContext } from '../sheets-migration/sheet-migration-split';
import type { Env } from '../types';
import {
  makeArticleTextDocument,
  readsBack,
  type PagesHost,
  type PagesTextDocument,
} from './pages-migration-make';
import type { PagesRunCounts } from './pages-migration-plan';

/** The switch's values. */
export const PAGES_MIGRATION_RUN = 'run';
export const PAGES_MIGRATION_RESTORE = 'restore';
/** Documents one sweep runs (D671): a run writes whole documents. */
export const PAGES_RUN_BATCH = 5;
/** A failed run or restore is tried again at most once an hour. */
export const PAGES_RUN_RETRY_MS = 3_600_000;

const LOG = '[migrate-pages]';

/** One document's outcome, as D1 records it. */
export type PagesRunOutcome =
  | { readonly outcome: 'none'; readonly room?: string }
  | {
      readonly outcome: 'migrated';
      readonly counts: PagesRunCounts;
      readonly textDocuments: readonly string[];
      readonly room: string;
    }
  | { readonly outcome: 'failed'; readonly reason: string; readonly room?: string };

export type PagesRunSweep = { found: number; migrated: number; failed: number };

function outcomeStatement(env: Env, documentId: string, run: PagesRunOutcome, now: number) {
  const c = run.outcome === 'migrated' ? run.counts : null;
  return env.DB.prepare(
    `INSERT INTO pages_migration_runs
       (document_id, outcome, tabs, articles, article_pages, infographic_pages, text_documents, ran_at, error, room_id)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
     ON CONFLICT (document_id) DO UPDATE SET outcome = excluded.outcome, tabs = excluded.tabs,
       articles = excluded.articles, article_pages = excluded.article_pages,
       infographic_pages = excluded.infographic_pages, text_documents = excluded.text_documents,
       ran_at = excluded.ran_at, error = excluded.error, room_id = excluded.room_id`,
  ).bind(
    documentId,
    run.outcome,
    c?.tabs ?? 0,
    c?.articles ?? 0,
    c?.articlePages ?? 0,
    c?.infographicPages ?? 0,
    run.outcome === 'migrated' ? JSON.stringify(run.textDocuments) : null,
    now,
    run.outcome === 'failed' ? run.reason : null,
    run.room ?? null,
  );
}

// Removes the text documents this try made (never one found from an earlier try), so a retry starts afresh.
async function discard(env: Env, host: PagesHost, made: readonly PagesTextDocument[], why: string) {
  const ids = made.filter((m) => !m.found).map((m) => m.documentId);
  if (ids.length === 0) return;
  const now = Date.now();
  for (const id of ids) await trashDocument(env, id, now);
  await purgeDocuments(env, ids);
  console.warn(`${LOG} text.discarded ${host.id} count=${ids.length} ${why}`);
}

/** Run one document: its room's seed, each text document made and read back, then the room's landing. */
export async function runPagesDocument(env: Env, host: PagesHost): Promise<PagesRunOutcome> {
  const room = documentRoom(env, host.id);
  const asked = await room.pagesMigrationRun(host.name);
  if (asked.outcome === 'none' || asked.outcome === 'failed') return asked;
  if (asked.outcome === 'migrated')
    return { outcome: 'failed', reason: 'check=plan', room: asked.room };
  const ctx = await ownerRouteContext(env, host.ownerId);
  const made: PagesTextDocument[] = [];
  for (const article of asked.seed.articles) {
    const one = await makeArticleTextDocument(ctx, host, article);
    if ('refused' in one) {
      await discard(env, host, made, one.refused);
      return { outcome: 'failed', reason: one.refused, room: asked.room };
    }
    made.push(one);
    if (!(await readsBack(ctx, one, article))) {
      console.error(`${LOG} article-refused ${host.id} check=copy article=${article.articleId}`);
      await discard(env, host, made, 'check=copy');
      return { outcome: 'failed', reason: 'check=copy', room: asked.room };
    }
    const blocks = article.writing.paragraphs.length;
    console.info(
      `${LOG} article-migrated ${host.id} article=${article.articleId} text=${one.documentId} blocks=${blocks}`,
    );
  }
  let landed;
  try {
    landed = await room.pagesMigrationRun(host.name, {
      made: made.map(({ articleId, documentId, name }) => ({ articleId, documentId, name })),
      edits: asked.seed.edits,
    });
  } catch (error) {
    await discard(env, host, made, error instanceof Error ? error.name : typeof error);
    throw error;
  }
  if (landed.outcome !== 'migrated') {
    const reason = landed.outcome === 'failed' ? landed.reason : `check=${landed.outcome}`;
    await discard(env, host, made, reason);
    return { outcome: 'failed', reason, room: landed.room };
  }
  return {
    outcome: 'migrated',
    counts: landed.counts,
    textDocuments: made.map((m) => m.documentId),
    room: landed.room,
  };
}

export async function sweepPagesMigrationRun(env: Env, now: number): Promise<PagesRunSweep> {
  if (env.PAGES_MIGRATION !== PAGES_MIGRATION_RUN) return { found: 0, migrated: 0, failed: 0 };
  const due = await env.DB.prepare(
    `SELECT d.id, d.name, d.owner_id, d.team_id, d.folder_id
       FROM documents d LEFT JOIN pages_migration_runs r ON r.document_id = d.id
      WHERE r.document_id IS NULL OR (r.outcome = 'failed' AND r.ran_at < ?1)
      ORDER BY r.document_id IS NOT NULL, d.created_at
      LIMIT ?2`,
  )
    .bind(now - PAGES_RUN_RETRY_MS, PAGES_RUN_BATCH)
    .all<{
      id: string;
      name: string;
      owner_id: string;
      team_id: string | null;
      folder_id: string | null;
    }>();
  const docs = due.results ?? [];
  const result = { found: docs.length, migrated: 0, failed: 0 };
  if (docs.length === 0) return result;
  // One at a time: each run writes whole documents, and each outcome lands before the next is asked.
  for (const row of docs) {
    const host: PagesHost = {
      id: row.id,
      name: row.name,
      ownerId: row.owner_id,
      teamId: row.team_id,
      folderId: row.folder_id,
    };
    let run: PagesRunOutcome;
    try {
      run = await runPagesDocument(env, host);
    } catch (error) {
      console.error(`${LOG} failed ${row.id} threw`, error);
      run = { outcome: 'failed', reason: error instanceof Error ? error.name : typeof error };
    }
    if (run.outcome === 'migrated') {
      result.migrated++;
      const c = run.counts;
      console.info(
        `${LOG} migrated ${row.id} articles=${c.articles} pages=${c.articlePages} infographics=${c.infographicPages} room=${run.room}`,
      );
    } else if (run.outcome === 'failed') {
      result.failed++;
      console.error(`${LOG} failed ${row.id} ${run.reason}`);
    } else console.info(`${LOG} none ${row.id}`);
    await outcomeStatement(env, row.id, run, now).run();
  }
  console.log(
    `${LOG} run sweep found=${result.found} migrated=${result.migrated} failed=${result.failed}`,
  );
  return result;
}

export type PagesRestoreSweep = { found: number; restored: number; failed: number };

export async function sweepPagesMigrationRestore(
  env: Env,
  now: number,
): Promise<PagesRestoreSweep> {
  if (env.PAGES_MIGRATION !== PAGES_MIGRATION_RESTORE) return { found: 0, restored: 0, failed: 0 };
  const due = await env.DB.prepare(
    `SELECT document_id, text_documents FROM pages_migration_runs
      WHERE outcome = 'migrated' AND (restore_tried_at IS NULL OR restore_tried_at < ?1)
      ORDER BY ran_at
      LIMIT ?2`,
  )
    .bind(now - PAGES_RUN_RETRY_MS, PAGES_RUN_BATCH)
    .all<{ document_id: string; text_documents: string | null }>();
  const docs = due.results ?? [];
  const result = { found: docs.length, restored: 0, failed: 0 };
  for (const doc of docs) {
    let reason: string | null = null;
    try {
      const restored = await documentRoom(env, doc.document_id).pagesMigrationRestore();
      if (restored.outcome === 'failed') reason = restored.reason;
      else
        for (const id of JSON.parse(doc.text_documents ?? '[]') as string[])
          await trashDocument(env, id, now);
    } catch (error) {
      reason = error instanceof Error ? error.name : typeof error;
    }
    if (reason) {
      result.failed++;
      console.error(`${LOG} restore.failed ${doc.document_id} ${reason}`);
      await env.DB.prepare(
        'UPDATE pages_migration_runs SET restore_error = ?, restore_tried_at = ? WHERE document_id = ?',
      )
        .bind(reason, now, doc.document_id)
        .run();
      continue;
    }
    result.restored++;
    console.info(`${LOG} restored ${doc.document_id}`);
    await env.DB.prepare(
      `UPDATE pages_migration_runs SET outcome = 'restored', restore_error = NULL, restore_tried_at = ?
        WHERE document_id = ?`,
    )
      .bind(now, doc.document_id)
      .run();
  }
  console.info(
    `${LOG} restore sweep found=${result.found} restored=${result.restored} failed=${result.failed}`,
  );
  return result;
}
