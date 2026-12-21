// A PDF tab's search text as its room pushes it to content search (docs/specs/013-workspace/content-search.md "What is
// searched"; docs/specs/035-pdf-documents/live-editing-and-storage.md "What the servers make"): the stored file's text
// read once per stored file by the engine in this Worker and kept in the room, then laid out page by page with the
// live changes (search-text.ts). A protected PDF is found by its name only. Loaded only when a PDF tab is drained.
import type { BlobKey } from '@livedoc/document';
import {
  PDF_SERVER_READ_MAX_BYTES,
  pdfSearchText,
  type PdfLiveChanges,
  type StoredText,
} from '@livedoc/pdf-documents';
import { withAgentEngine } from './pdf-agent-views';
import { documentBlobBytes } from './pdf-room-bake';
import type { DocumentEnv } from '../types';

/** What was read of a stored file: its text and whether it is signed, or why its text is not known. */
export type PdfFileReading =
  | ({ readonly state: 'read'; readonly signed: boolean } & StoredText)
  | { readonly state: 'protected' | 'unreadable' | 'too-large' };

type Env = DocumentEnv & { readonly FILES?: R2Bucket };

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
 * The stored file's reading: the room's own row where it has one, else read now and kept. Null where it cannot be read
 * now and may be later (no file storage, the bytes not found, the engine failing), which is logged and not kept.
 */
export async function pdfFileReading(
  env: Env,
  documentId: string,
  file: { readonly blob: BlobKey; readonly size: number },
): Promise<PdfFileReading | null> {
  const row = await env.DOCUMENT_DB.prepare('SELECT reading FROM pdf_file_readings WHERE blob = ?')
    .bind(file.blob)
    .first<{ reading: string }>();
  const kept = row ? parseReading(row.reading) : null;
  if (kept) return kept;
  const started = Date.now();
  const keep = async (reading: PdfFileReading) => {
    await env.DOCUMENT_DB.prepare(
      'INSERT OR REPLACE INTO pdf_file_readings (blob, reading, read_at) VALUES (?, ?, ?)',
    )
      .bind(file.blob, JSON.stringify(reading), Date.now())
      .run();
    const pages = reading.state === 'read' ? reading.names.length : 0;
    console.info(
      `[pdf] file-read blob=${file.blob.slice(0, 8)} state=${reading.state} pages=${pages} ms=${Date.now() - started}`,
    );
    return reading;
  };
  if (file.size > PDF_SERVER_READ_MAX_BYTES) return keep({ state: 'too-large' });
  const { FILES } = env;
  if (!FILES) return null;
  try {
    const bytes = await documentBlobBytes({ ...env, FILES }, documentId, file.blob);
    if (!bytes) {
      console.warn(`[pdf] file-read-failed blob=${file.blob.slice(0, 8)} reason=missing`);
      return null;
    }
    const read = await withAgentEngine((engine, { readStoredText }) =>
      readStoredText(engine, bytes),
    );
    if (!read.ok)
      return keep({ state: read.refusal === 'pdf_protected' ? 'protected' : 'unreadable' });
    return keep({ state: 'read', names: read.names, texts: read.texts, signed: read.signed });
  } catch (error) {
    console.warn(
      `[pdf] file-read-failed blob=${file.blob.slice(0, 8)} reason=engine`,
      String(error),
    );
    return null;
  }
}

/** The tab's search text: its pages as they stand, or nothing for a protected PDF, found by its name only. */
export async function pdfTabSearchText(
  env: Env,
  documentId: string,
  file: { readonly blob: BlobKey; readonly size: number },
  live: ReturnType<typeof PdfLiveChanges.load>,
): Promise<string> {
  const reading = await pdfFileReading(env, documentId, file);
  if (reading?.state === 'protected') return '';
  return pdfSearchText(reading?.state === 'read' ? reading : null, live);
}
