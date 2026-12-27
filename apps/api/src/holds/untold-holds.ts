// The documents whose rooms have not told what they hold (docs/specs/009-elements/images.md "Asking the rooms"): each
// is asked, a few a minute, until its versions' and histories' pictures and files are in D1. Until then both sweeps
// wait for everything it could hold. Nothing to ask is one indexed read.
import { documentRoom } from '../document-room/document-client';
import type { Env } from '../types';
import { HOLDS_RETRY_MS } from './untold';

type AskEnv = Pick<Env, 'DB' | 'DOCUMENT_ROOM'>;

/** (default) Documents asked a minute: a wake of a room each, twice for one that had something to tell. */
export const HOLDS_ASK_BATCH = 25;
const HOLDS_ASK_CONCURRENCY = 5;
/** (default) A room that is telling now is asked again after its drain. */
const HOLDS_TELLING_MS = 2 * 60_000;

export async function askUntoldHolds(
  env: AskEnv,
  now: number,
): Promise<{ asked: number; told: number; failed: number }> {
  const due = await env.DB.prepare(
    `SELECT id FROM documents WHERE holds_ask_at IS NOT NULL AND holds_ask_at <= ?1
      ORDER BY holds_ask_at, id LIMIT ?2`,
  )
    .bind(now, HOLDS_ASK_BATCH)
    .all<{ id: string }>();
  const result = { asked: due.results.length, told: 0, failed: 0 };
  if (result.asked === 0) return result;
  const answers: D1PreparedStatement[] = [];
  const queue = due.results.map((row) => row.id);
  const worker = async () => {
    for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
      let next: number | null;
      try {
        next = (await documentRoom(env, id).tellHolds()) ? null : now + HOLDS_TELLING_MS;
        if (next === null) result.told++;
      } catch (error) {
        console.error(`[holds] ask failed id=${id}`, error);
        result.failed++;
        next = now + HOLDS_RETRY_MS;
      }
      answers.push(
        env.DB.prepare('UPDATE documents SET holds_ask_at = ?2 WHERE id = ?1').bind(id, next),
      );
    }
  };
  await Promise.all(Array.from({ length: HOLDS_ASK_CONCURRENCY }, worker));
  await env.DB.batch(answers);
  console.log(`[holds] asked=${result.asked} told=${result.told} failed=${result.failed}`);
  return result;
}
