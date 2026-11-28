// The Pages migration's dry-run sweep (docs/specs/034-text-documents/migration.md "Running it"): off unless the Worker
// variable `PAGES_MIGRATION` is `dry`. Then each minute it asks up to PAGES_DRY_BATCH rooms of documents not counted
// yet (or whose try failed an hour ago) what the migration would do, read without writing, and writes each answer to
// D1 as counts for the operator's read-only script. It never changes a document.
import { documentRoom } from '../document-room/document-client';
import type { Env } from '../types';
import {
  PAGES_COUNT_COLUMNS,
  type PagesMigrationCounts,
  type PagesRoomPlan,
} from './pages-migration-count';

/** The switch: absent or anything else is off. `run` and `restore` are the migration's own, built after the counts. */
export const PAGES_MIGRATION_DRY = 'dry';
/** Documents one sweep counts. */
export const PAGES_DRY_BATCH = 25;
/** Rooms asked at once: Workers' open connections. */
export const PAGES_DRY_CONCURRENCY = 6;
/** A failed count is tried again at most once an hour. */
export const PAGES_DRY_RETRY_MS = 3_600_000;

export type PagesDrySweep = { found: number; counted: number; failed: number };

type SweepEnv = Pick<Env, 'DB' | 'DOCUMENT_ROOM' | 'PAGES_MIGRATION'>;

const COUNT_KEYS = Object.keys(PAGES_COUNT_COLUMNS) as (keyof PagesMigrationCounts)[];
const COLUMNS = COUNT_KEYS.map((key) => PAGES_COUNT_COLUMNS[key]);

const UPSERT = `INSERT INTO pages_migration_plans (document_id, kind, ${COLUMNS.join(', ')}, planned_at, error, room_id)
  VALUES (${['?', '?', ...COLUMNS.map(() => '?'), '?', '?', '?'].join(', ')})
  ON CONFLICT (document_id) DO UPDATE SET kind = excluded.kind, ${COLUMNS.map((c) => `${c} = excluded.${c}`).join(', ')},
    planned_at = excluded.planned_at, error = excluded.error, room_id = excluded.room_id`;

function planStatement(
  env: SweepEnv,
  documentId: string,
  plan: PagesRoomPlan | { error: string },
  now: number,
): D1PreparedStatement {
  const ok = 'kind' in plan;
  return env.DB.prepare(UPSERT).bind(
    documentId,
    ok ? plan.kind : 'failed',
    ...COUNT_KEYS.map((key) => (ok ? plan.counts[key] : 0)),
    now,
    ok ? null : plan.error,
    ok ? plan.room : null,
  );
}

const pagesOf = (c: PagesMigrationCounts) =>
  c.pagesUnchosen +
  c.pagesInfographic +
  c.pagesArticle +
  c.pagesSlide +
  c.pagesLogo +
  c.pagesWireframe;

export async function sweepPagesMigrationDry(env: SweepEnv, now: number): Promise<PagesDrySweep> {
  if (env.PAGES_MIGRATION !== PAGES_MIGRATION_DRY) return { found: 0, counted: 0, failed: 0 };
  const due = await env.DB.prepare(
    `SELECT d.id FROM documents d LEFT JOIN pages_migration_plans p ON p.document_id = d.id
      WHERE p.document_id IS NULL OR (p.kind = 'failed' AND p.planned_at < ?1)
      ORDER BY p.document_id IS NOT NULL, d.created_at
      LIMIT ?2`,
  )
    .bind(now - PAGES_DRY_RETRY_MS, PAGES_DRY_BATCH)
    .all<{ id: string }>();
  const docs = due.results ?? [];
  if (docs.length === 0) return { found: 0, counted: 0, failed: 0 };
  const writes: D1PreparedStatement[] = [];
  let failed = 0;
  let next = 0;
  const worker = async () => {
    while (next < docs.length) {
      const { id } = docs[next++]!;
      try {
        const plan = await documentRoom(env, id).pagesMigrationDry();
        console.info(
          `[migrate-pages] dry ${id} kind=${plan.kind} articles=${plan.counts.articles} pages=${pagesOf(plan.counts)} tabs=${plan.counts.tabsWithPages} room=${plan.room}`,
        );
        writes.push(planStatement(env, id, plan, now));
      } catch (error) {
        const reason = error instanceof Error ? error.name : typeof error;
        console.error(`[migrate-pages] failed ${id} ${reason}`, error);
        failed++;
        writes.push(planStatement(env, id, { error: reason }, now));
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(PAGES_DRY_CONCURRENCY, docs.length) }, worker));
  await env.DB.batch(writes);
  const result = { found: docs.length, counted: docs.length - failed, failed };
  console.log(
    `[migrate-pages] dry sweep found=${result.found} counted=${result.counted} failed=${result.failed}`,
  );
  return result;
}
