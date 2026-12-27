// A changeset's pages insert-from (docs/specs/035-pdf-documents/agents.md "How a changeset is written"): each PDF
// document it names read in its own room, once, as the token owner's own; its bake held to the cap and to this
// document's owner's allowance before anything applies; and kept as their blob only once the changeset applies.
import { FILE_TAB_MAX_BYTES, type BlobKey } from '@livedoc/document';
import type { PdfInsertFile, PdfOpLine } from '@livedoc/pdf-documents';
import { allowanceLeft } from '../blob-store/allowance';
import { keepBlob } from '../blob-store/keep-blob';
import { getDocumentMeta, heldBlob } from '../db';
import { documentRoom } from '../document-room/document-client';
import type { PdfInsertRead, PdfInsertReadRefusal } from '../pdf-documents/pdf-insert-read';
import type { PdfAsker } from '../pdf-reader/reader-time';
import type { DocumentEnv } from '../types';

/** Why an insert-from was refused before anything applied, each by name. */
export type InsertFromRefusal =
  | PdfInsertReadRefusal
  | 'invalid_operation'
  | 'document_not_found'
  | 'file_too_large'
  | 'usage_exceeded'
  | 'room_unavailable';

/** A bake to keep once the changeset applies. */
type ToKeep = { readonly document: string; readonly key: BlobKey; readonly bytes: Uint8Array };

export type InsertFilesRead =
  | {
      readonly ok: true;
      readonly files: ReadonlyMap<string, PdfInsertFile>;
      readonly keep: readonly ToKeep[];
    }
  | {
      readonly ok: false;
      readonly error: InsertFromRefusal;
      readonly message: string;
      readonly line: number;
      readonly operation: number;
    };

/** Whose the changeset is, and the document it lands on. */
export type InsertFromAsk = {
  readonly env: DocumentEnv;
  /** The document the pages are inserted into, and its owner, whose blob each bake becomes. */
  readonly into: { readonly id: string; readonly ownerId: string };
  /** The token's owner, who must own each document named. */
  readonly owner: string;
  /** Whom the PDF reader's time is counted for. */
  readonly asker: PdfAsker;
};

const READ_WORDS: Readonly<Record<PdfInsertReadRefusal, string>> = {
  not_a_pdf_document: 'holds no PDF',
  pdf_protected: 'asks a password, or its changes cannot be baked into it',
  pdf_unreadable: 'could not be read or baked',
  pdf_too_large_for_server: 'is too large to insert here',
  files_unavailable: 'cannot be read: its file is out of reach',
  pdf_asks_too_much: 'draws or unpacks more than this server reads of one PDF',
  pdf_reader_failed: 'stopped the PDF reader',
  pdf_stops_reader: 'stopped the PDF reader more than once and is not read here again',
  rate_limited: 'was not read: too many PDFs were read for you this minute',
};

async function readInRoom(ask: InsertFromAsk, document: string): Promise<PdfInsertRead | null> {
  try {
    return await documentRoom(ask.env, document).pdfInsertFile(ask.asker);
  } catch (error) {
    console.warn(`[pdf] insert-from room-failed document=${document} error=${String(error)}`);
    return null;
  }
}

/** Each document the operations insert from, read once; or the first line refused. */
export async function readInsertFiles(
  ask: InsertFromAsk,
  ops: readonly PdfOpLine[],
): Promise<InsertFilesRead> {
  const files = new Map<string, PdfInsertFile>();
  const keep: ToKeep[] = [];
  let bytes = 0;
  for (const { op, line, operation } of ops) {
    if (op.op !== 'pages-insert-from' || files.has(op.document)) continue;
    const refuse = (error: InsertFromRefusal, message: string): InsertFilesRead => {
      console.warn(`[pdf] insert-from refused name=${error} document=${op.document} line=${line}`);
      return { ok: false, error, message, line, operation };
    };
    if (op.document === ask.into.id)
      return refuse('invalid_operation', 'a document’s pages are not inserted from itself');
    const meta = await getDocumentMeta(ask.env, op.document);
    if (!meta || meta.ownerId !== ask.owner)
      return refuse('document_not_found', `no document ${op.document} of yours`);
    const read = await readInRoom(ask, op.document);
    if (!read) return refuse('room_unavailable', `the document ${op.document} is out of reach`);
    if (!read.ok)
      return refuse(read.refusal, `the document ${op.document} ${READ_WORDS[read.refusal]}`);
    if (read.bytes.byteLength > FILE_TAB_MAX_BYTES)
      return refuse('file_too_large', `the document ${op.document} is too large to keep`);
    if (!(await heldBlob(ask.env, ask.into.ownerId, read.key))) {
      bytes += read.bytes.byteLength;
      const left = await allowanceLeft(ask.env, ask.into.ownerId);
      if (left !== null && bytes > left)
        return refuse('usage_exceeded', 'the document’s owner has no room left for its files');
      keep.push({ document: op.document, key: read.key, bytes: read.bytes });
    }
    files.set(op.document, { file: read.key, pages: read.pages });
  }
  return { ok: true, files, keep };
}

/** Keeps each bake as the owner's blob; false where one could not be kept, which the log names. */
export async function keepInsertFiles(
  ask: InsertFromAsk,
  keep: readonly ToKeep[],
): Promise<boolean> {
  const bucket = ask.env.FILES;
  if (keep.length > 0 && !bucket) return false;
  for (const { document, key, bytes } of keep) {
    const kept = await keepBlob(
      { env: ask.env, bucket: bucket!, ownerId: ask.into.ownerId, key, documentId: ask.into.id },
      bytes.byteLength,
      new Blob([bytes]).stream(),
    );
    if (kept !== 'stored' && kept !== 'held') {
      console.warn(
        `[pdf] insert-from unkept name=${kept} document=${document} key=${key.slice(0, 8)}`,
      );
      return false;
    }
    console.info(
      `[pdf] insert-from kept document=${ask.into.id} from=${document} key=${key.slice(0, 8)} bytes=${bytes.byteLength}`,
    );
  }
  return true;
}
