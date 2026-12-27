// The mark a try leaves before it starts (docs/specs/035-pdf-documents/performance.md "A try leaves a mark"): one row a
// try, taken away when the engine answered. What stays is a try that ended in nothing. It lies in the database all
// documents share, by the file's own key, so a file held by many documents is tried as one.
import type { BlobKey } from '@livedoc/document';
import { PDF_SERVER_ENGINE_VERSION } from '@livedoc/pdf-documents';
import type { Env } from '../types';

type Db = Pick<Env, 'DB'>;

/** What was tried: a file that cannot be drawn may still be read. */
export type PdfWork = 'read' | 'draw';

/** (default) How often one file may end the engine, reading or drawing it, before that is left alone. */
export const PDF_READER_TRIES_MAX = 2;
/** (default) How long a try may run before its mark counts as one that ended in nothing: past the reader's own limit. */
export const PDF_READER_TRY_MS = 120_000;

/**
 * Marks a try of the file and answers its id; null where the file has ended the engine too often. A try nobody settled
 * counts where the engine runs in the asker itself (`inAsker`), which ended with it; elsewhere the asker sees the
 * reader end, so a mark left alone says only that the asker went away.
 */
export async function beginTry(
  env: Db,
  blob: BlobKey,
  work: PdfWork,
  now: number,
  inAsker: boolean,
): Promise<string | null> {
  const id = crypto.randomUUID();
  const { meta } = await env.DB.prepare(
    `INSERT INTO pdf_reader_tries (id, blob, engine, work, started_at, failed)
     SELECT ?1, ?2, ?3, ?4, ?5, 0
      WHERE (SELECT COUNT(*) FROM pdf_reader_tries
              WHERE blob = ?2 AND engine = ?3 AND work = ?4
                AND (failed = 1 OR (?8 = 1 AND started_at < ?6))) < ?7`,
  )
    .bind(
      id,
      blob,
      PDF_SERVER_ENGINE_VERSION,
      work,
      now,
      now - PDF_READER_TRY_MS,
      PDF_READER_TRIES_MAX,
      inAsker ? 1 : 0,
    )
    .run();
  return meta.changes > 0 ? id : null;
}

/** The engine answered: the try leaves nothing behind. */
export async function endTry(env: Db, id: string): Promise<void> {
  await env.DB.prepare('DELETE FROM pdf_reader_tries WHERE id = ?').bind(id).run();
}

/** The engine did not answer: the mark counts from now on. */
export async function failTry(env: Db, id: string): Promise<void> {
  await env.DB.prepare('UPDATE pdf_reader_tries SET failed = 1 WHERE id = ?').bind(id).run();
}

/**
 * The nightly sweep: marks of engines before this one, and where the reader has a Worker of its own those nobody
 * settled; neither holds a file back.
 */
export async function deleteOldReaderTries(
  env: Pick<Env, 'DB' | 'PDF_READER'>,
  now: number,
): Promise<number> {
  const { meta } = await env.DB.prepare(
    'DELETE FROM pdf_reader_tries WHERE engine <> ?1 OR (?2 = 1 AND failed = 0 AND started_at < ?3)',
  )
    .bind(PDF_SERVER_ENGINE_VERSION, env.PDF_READER ? 1 : 0, now - PDF_READER_TRY_MS)
    .run();
  return meta.changes;
}
