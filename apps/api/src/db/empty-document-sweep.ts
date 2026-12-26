// Empty document clean-up (docs/specs/013-workspace/empty-document-cleanup.md): the daily cron moves every live document
// that holds nothing, unsaved for 30 days, to the Trash. It stamps the sweep's own time, so the Trash's purge still gives
// it the full 30 days there.
//
// A stored content summary only nominates: it was counted by the code of the day the document was last saved. The
// document's room, asked before the move, counts the content anew and looks in its history, so what counts as content
// today decides, whatever the summary says.

import { EMPTY_DOCUMENT_STALE_MS } from '@livedoc/api-schema';
import { documentRoom } from '../document-room/document-client';
import type { Env } from '../types';

// Documents asked and written together, and at most how many a run asks (D144): with the room purges of the same run,
// under the calls one Worker invocation may make. A larger backlog drains over the following days, oldest save first.
const EMPTY_SWEEP_BATCH = 100;
const EMPTY_SWEEP_MAX_BATCHES = 3;
// Rooms asked at once: Workers' open connections.
const EMPTY_SWEEP_CONCURRENCY = 6;

type Nominee = { id: string; saved_at: number; content_summary: string };
// `holds`: the summary counted anew, of a document that holds something after all; null of an empty one.
type Verdict = { nominee: Nominee; holds: string | null };

// A document whose summary has never landed is unknown and stays (docs/specs/006-document/document-storage.md "The
// content summary"). Read in pages by last save, so a room that does not answer never holds back those after it.
const NOMINEES = `
  SELECT d.id, d.saved_at, d.content_summary FROM documents d
   WHERE d.trashed_at IS NULL AND d.saved_at <= ?1
     AND d.content_summary IS NOT NULL
     AND json_extract(d.content_summary, '$.hasContent') = 0
     AND (d.saved_at > ?2 OR (d.saved_at = ?2 AND d.id > ?3))
   ORDER BY d.saved_at ASC, d.id ASC
   LIMIT ?4`;

// The move holds only for the document as its room was asked about it: one saved or summarised since stays.
const MOVE = `
  UPDATE documents SET trashed_at = ?1, trash_reason = 'empty'
   WHERE id = ?2 AND trashed_at IS NULL AND saved_at = ?3 AND content_summary IS ?4`;

// A document that holds something after all is no nominee again until its next save; its saved time stands.
const KEEP = `
  UPDATE documents SET content_summary = ?1
   WHERE id = ?2 AND saved_at = ?3 AND content_summary IS ?4`;

// Null when the room did not answer: the document stays, and is asked again tomorrow.
async function verdictOf(env: Env, nominee: Nominee): Promise<Verdict | null> {
  try {
    const summary = await documentRoom(env, nominee.id).recountContent();
    return { nominee, holds: summary.hasContent ? JSON.stringify(summary) : null };
  } catch (error) {
    const reason = error instanceof Error ? error.name : typeof error;
    console.error(`[empty-sweep] unanswered document=${nominee.id} error=${reason}`, error);
    return null;
  }
}

async function verdictsOf(env: Env, nominees: readonly Nominee[]): Promise<Verdict[]> {
  const verdicts: (Verdict | null)[] = [];
  let next = 0;
  const worker = async () => {
    while (next < nominees.length) verdicts.push(await verdictOf(env, nominees[next++]!));
  };
  await Promise.all(
    Array.from({ length: Math.min(EMPTY_SWEEP_CONCURRENCY, nominees.length) }, worker),
  );
  return verdicts.filter((verdict) => verdict !== null);
}

const verdictStatement = (env: Env, { nominee, holds }: Verdict, now: number) => {
  const { id, saved_at, content_summary } = nominee;
  return holds === null
    ? env.DB.prepare(MOVE).bind(now, id, saved_at, content_summary)
    : env.DB.prepare(KEEP).bind(holds, id, saved_at, content_summary);
};

// Move what is empty and stale at `now` to the Trash, asking at most maxBatches x batch rooms per run. Returns how many
// moved.
export async function trashEmptyDocuments(
  env: Env,
  now: number,
  opts: { batch?: number; maxBatches?: number } = {},
): Promise<number> {
  const batch = opts.batch ?? EMPTY_SWEEP_BATCH;
  const maxBatches = opts.maxBatches ?? EMPTY_SWEEP_MAX_BATCHES;
  const cutoff = now - EMPTY_DOCUMENT_STALE_MS;
  let after = { saved_at: -1, id: '' };
  let asked = 0;
  let answered = 0;
  let kept = 0;
  let moved = 0;
  for (let round = 0; round < maxBatches; round++) {
    const { results: nominees } = await env.DB.prepare(NOMINEES)
      .bind(cutoff, after.saved_at, after.id, batch)
      .all<Nominee>();
    if (nominees.length === 0) break;
    asked += nominees.length;
    after = nominees.at(-1)!;
    const verdicts = await verdictsOf(env, nominees);
    answered += verdicts.length;
    if (verdicts.length > 0) {
      const written = await env.DB.batch(verdicts.map((v) => verdictStatement(env, v, now)));
      verdicts.forEach(({ nominee, holds }, i) => {
        if ((written[i]?.meta.changes ?? 0) === 0) return;
        if (holds === null) {
          moved++;
          return;
        }
        kept++;
        console.info(`[empty-sweep] kept document=${nominee.id}, its room holds content`);
      });
    }
    if (nominees.length < batch) break;
  }
  console.info(
    `[empty-sweep] asked=${asked} moved=${moved} kept=${kept} unanswered=${asked - answered}`,
  );
  return moved;
}
