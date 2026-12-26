// A PDF tab's search text as its room pushes it to content search (docs/specs/013-workspace/content-search.md "What is
// searched"; docs/specs/035-pdf-documents/live-editing-and-storage.md "What the servers make"): the stored file's text
// read once per stored file by the PDF reader (pdf-reader/) and kept in the room, then laid out page by page with the
// live changes (search-text.ts). A protected PDF is found by its name only. Loaded only when a PDF tab is drained.
import type { BlobKey } from '@livedoc/document';
import {
  PDF_SEARCH_READ_PAGES_A_DRAIN,
  PDF_SEARCH_READ_PAGES_BY_WORKER,
  PDF_SERVER_ENGINE_VERSION,
  PDF_SERVER_READ_MAX_BYTES,
  pdfSearchText,
  type PdfLiveChanges,
  type StoredText,
} from '@livedoc/pdf-documents';
import { documentOwnerBlob } from '../db/blobs';
import { askPdfReader } from '../pdf-reader/ask-reader';
import type { DocumentEnv } from '../types';

/**
 * What was read of a stored file: its text and whether it is signed, or why its text is not known; while it is being
 * read a slice a drain, the texts so far and the page to read next.
 */
export type PdfFileReading =
  | ({ readonly state: 'read'; readonly signed: boolean } & StoredText)
  | ({ readonly state: 'reading'; readonly signed: boolean; readonly next: number } & StoredText)
  | { readonly state: 'protected' | 'unreadable' | 'too-large' }
  /** It asks too much of the engine, or has stopped it too often: left alone until another version reads it. */
  | { readonly state: 'left-alone'; readonly engine: string };

type Env = DocumentEnv;

const pagesADrain = (env: Env): number =>
  env.PDF_READER ? PDF_SEARCH_READ_PAGES_BY_WORKER : PDF_SEARCH_READ_PAGES_A_DRAIN;

function parseReading(text: string): PdfFileReading | null {
  try {
    const value = JSON.parse(text) as PdfFileReading;
    return typeof value === 'object' && value !== null && typeof value.state === 'string'
      ? value
      : null;
  } catch {
    return null;
  }
}

/**
 * The stored file's reading: the room's own row where it has one, else read now, `most` pages at a time, and kept; a
 * row still `reading` reads its next slice. Null where it cannot be read now and may be later (no file storage, the
 * bytes not found, a first failure of the engine), which is logged and not kept.
 */
export async function pdfFileReading(
  env: Env,
  documentId: string,
  file: { readonly blob: BlobKey; readonly size: number },
  most: number = pagesADrain(env),
): Promise<PdfFileReading | null> {
  const row = await env.DOCUMENT_DB.prepare('SELECT reading FROM pdf_file_readings WHERE blob = ?')
    .bind(file.blob)
    .first<{ reading: string }>();
  const kept = row ? parseReading(row.reading) : null;
  const again = kept?.state === 'left-alone' && kept.engine !== PDF_SERVER_ENGINE_VERSION;
  if (kept && kept.state !== 'reading' && !again) return kept;
  const sofar = kept?.state === 'reading' ? kept : null;
  const started = Date.now();
  const keep = async (reading: PdfFileReading) => {
    await env.DOCUMENT_DB.prepare(
      'INSERT OR REPLACE INTO pdf_file_readings (blob, reading, read_at) VALUES (?, ?, ?)',
    )
      .bind(file.blob, JSON.stringify(reading), Date.now())
      .run();
    const pages =
      reading.state === 'read' || reading.state === 'reading' ? reading.texts.length : 0;
    console.info(
      `[pdf] file-read blob=${file.blob.slice(0, 8)} state=${reading.state} pages=${pages} ms=${Date.now() - started}`,
    );
    return reading;
  };
  if (file.size > PDF_SERVER_READ_MAX_BYTES) return keep({ state: 'too-large' });
  const failed = (reason: string) => {
    console.warn(`[pdf] file-read-failed blob=${file.blob.slice(0, 8)} reason=${reason}`);
    return null;
  };
  const held = await documentOwnerBlob(env, documentId, file.blob);
  if (!held) return failed('missing');
  const stored = { blob: file.blob, object: held.object };
  // Nobody asks for this: the room reads each stored file once, a slice a drain.
  const read = await askPdfReader(env, { blob: file.blob, asker: null, work: 'read' }, (reader) =>
    reader.text(stored, { from: sofar?.next ?? 0, most }),
  );
  if (!read.ok) {
    if (read.refusal === 'pdf_protected') return keep({ state: 'protected' });
    if (read.refusal === 'pdf_unreadable' && read.found === 'engine')
      return keep({ state: 'unreadable' });
    if (read.refusal === 'pdf_asks_too_much' || read.refusal === 'pdf_stops_reader') {
      failed(read.refusal === 'pdf_asks_too_much' ? `asks-${read.found}` : 'stops-reader');
      return keep({ state: 'left-alone', engine: PDF_SERVER_ENGINE_VERSION });
    }
    return failed(read.found);
  }
  const { names, signed, next } = read;
  const texts = [...(sofar?.texts ?? []), ...read.texts];
  return keep(
    next === null
      ? { state: 'read', names, texts, signed }
      : { state: 'reading', names, texts, signed, next },
  );
}

/**
 * The tab's search text: its pages as they stand, or nothing for a protected PDF, found by its name only. A file still
 * being read gives the pages read so far, and its tab is queued again so the next drain reads on.
 */
export async function pdfTabSearchText(
  env: Env,
  documentId: string,
  tabId: string,
  file: { readonly blob: BlobKey; readonly size: number },
  live: ReturnType<typeof PdfLiveChanges.load>,
  most: number = pagesADrain(env),
): Promise<string> {
  const reading = await pdfFileReading(env, documentId, file, most);
  if (reading?.state === 'protected') return '';
  if (reading?.state === 'reading') await oweAnotherDrain(env, documentId, tabId);
  const text = reading?.state === 'read' || reading?.state === 'reading' ? reading : null;
  return pdfSearchText(text, live);
}

/** The tab queued again, under a new row, so the drain that took the old one leaves it owed. */
async function oweAnotherDrain(env: Env, documentId: string, tabId: string): Promise<void> {
  await env.DOCUMENT_DB.batch([
    env.DOCUMENT_DB.prepare(
      "DELETE FROM outbox WHERE document_id = ? AND kind = 'tab' AND key = ?",
    ).bind(documentId, tabId),
    env.DOCUMENT_DB.prepare(
      "INSERT INTO outbox (document_id, kind, key) VALUES (?, 'tab', ?)",
    ).bind(documentId, tabId),
  ]);
}
