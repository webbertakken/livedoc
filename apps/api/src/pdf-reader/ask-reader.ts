// The one way to the PDF engine from the api and its rooms (docs/specs/035-pdf-documents/performance.md "Where the
// engine runs"): the file is marked as tried before the reader has it, the time it takes is counted for whoever asks,
// and the reader's Worker does the work, or this one where a host has no other.
import { waitUntil } from 'cloudflare:workers';
import type { BlobKey } from '@livedoc/document';
import { documentOwnerBlob } from '../db/blobs';
import type { DocumentEnv, Env } from '../types';
import type { NotRead, PdfReader, PdfTabFiles } from './pdf-reader';
import { beginTry, endTry, failTry, type PdfWork } from './reader-tries';
import { underReaderTime, type PdfAsker } from './reader-time';

/** Why the reader was not asked, or did not answer. */
export type ReaderRefusal =
  | 'files_unavailable'
  | 'rate_limited'
  /** The file has ended the engine as often as it may. */
  | 'pdf_stops_reader';

type Refused = { readonly ok: false; readonly refusal: string; readonly found: string };

async function readerOf(env: Env): Promise<PdfReader | null> {
  if (env.PDF_READER) return env.PDF_READER;
  const { FILES } = env;
  return FILES ? (await import('./read-here')).readHere({ FILES }) : null;
}

const notAsked = (refusal: ReaderRefusal, found: string): NotRead<ReaderRefusal> => ({
  ok: false,
  refusal,
  found,
});

/**
 * What is asked of which file, and whom the time is counted for: nobody for what a room reads by itself, a slice of a
 * stored file once.
 */
export type ReaderAsk = {
  readonly blob: BlobKey;
  readonly asker: PdfAsker | null;
  readonly work: PdfWork;
};

export async function askPdfReader<T extends { readonly ok: true } | Refused>(
  env: Env,
  { blob, asker, work }: ReaderAsk,
  ask: (reader: PdfReader) => Promise<T>,
): Promise<T | NotRead<ReaderRefusal | 'pdf_reader_failed'>> {
  const reader = await readerOf(env);
  if (!reader) return notAsked('files_unavailable', 'binding');
  const tried = async (): Promise<T | NotRead<ReaderRefusal | 'pdf_reader_failed'>> => {
    const id = await beginTry(env, blob, work, Date.now(), !env.PDF_READER);
    if (id === null) return notAsked('pdf_stops_reader', 'tries');
    let answer: T | NotRead<'pdf_reader_failed'>;
    try {
      answer = await ask(reader);
    } catch (error) {
      // The reader's Worker ended with the file in its hands, or could not be reached.
      console.error(`[pdf] reader-ended blob=${blob.slice(0, 8)}`, String(error));
      answer = { ok: false, refusal: 'pdf_reader_failed', found: 'ended' };
    }
    if (!answer.ok && answer.refusal === 'pdf_reader_failed') await failTry(env, id);
    else await endTry(env, id);
    return answer;
  };
  const answered = asker === null ? tried() : underReaderTime(env, asker, `${work} ${blob}`, tried);
  // Whoever asked may leave: the try goes on, so that its mark is settled and its time is taken.
  waitUntil(answered.catch(() => {}));
  return (await answered) ?? notAsked('rate_limited', 'reader-time');
}

/** Where a blob of the document's owner lies in object storage. */
export const objectOfBlob =
  (env: DocumentEnv, documentId: string): PdfTabFiles['objectOf'] =>
  async (key) =>
    (await documentOwnerBlob(env, documentId, key as BlobKey))?.object ?? null;
