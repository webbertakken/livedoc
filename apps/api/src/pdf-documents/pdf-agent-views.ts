// What an agent reads of a PDF tab (docs/specs/035-pdf-documents/agents.md "What a view reads"): the stored file and
// the live changes the room holds, baked as Download bakes them where the room can, read by the engine in this Worker
// with LiveDoc's own marks, threads, field values and recognised words from the live changes. The engine, the writer
// and the reader load only on this path.
import { blobKeyOf, type BlobKey } from '@livedoc/document';
import {
  PDF_SERVER_READ_MAX_BYTES,
  PDF_SERVER_READ_MAX_PAGES,
  PdfLiveChanges,
  type PdfAgentReading,
  type PdfEngine,
} from '@livedoc/pdf-documents';
import { readLiveTabStateAt } from '../live-tabs/live-tab-store';
import type { DocumentEnv } from '../types';
import { storedPdfTab } from './pdf-document-store';
import { PDF_LIVE_TAB } from './pdf-live-tab';
import { bakeInRoom, documentBlobBytes } from './pdf-room-bake';

/** Why an agent's view of a PDF tab was not read, each answered by name. */
export type PdfAgentReadRefusal =
  | 'pdf_not_found'
  | 'pdf_too_large_for_server'
  | 'pdf_protected'
  | 'pdf_unreadable'
  | 'files_unavailable';

export type PdfAgentReadAnswer =
  | {
      readonly ok: true;
      readonly reading: PdfAgentReading;
      /** Why the live changes are not in the text; null where the bake was read. */
      readonly notBaked: string | null;
      readonly rev: number;
    }
  | { readonly ok: false; readonly refusal: PdfAgentReadRefusal };

export type FilesEnv = DocumentEnv & { readonly FILES?: R2Bucket };

/** What an agent's read stands on: the stored file, the file read (the bake, or the stored file), and why not baked. */
export type LoadedPdfTab = {
  readonly ok: true;
  /** The stored file's key, as the tab's row names it. */
  readonly blob: BlobKey;
  /** The live changes as the room holds them. */
  readonly state: Uint8Array;
  readonly stored: Uint8Array<ArrayBuffer>;
  readonly file: Uint8Array<ArrayBuffer>;
  readonly live: ReturnType<typeof PdfLiveChanges.load>;
  readonly notBaked: string | null;
  readonly rev: number;
};

/** Logs a refusal of an agent's read, by name, with what was found. */
export function refusedRead<T extends PdfAgentReadRefusal | 'page_not_found'>(
  refusal: T,
  found: string,
): { readonly ok: false; readonly refusal: T } {
  console.warn(`[pdf] view-refused name=${refusal} found=${found}`);
  return { ok: false, refusal };
}

/** The PDF tab's stored file and the file an agent reads of it, held to the server's cap; or why not. */
export async function loadPdfTab(
  env: FilesEnv,
  documentId: string,
  tabId: string,
  most: number,
): Promise<LoadedPdfTab | { readonly ok: false; readonly refusal: PdfAgentReadRefusal }> {
  const tab = await storedPdfTab(env, documentId, tabId);
  if (!tab) return refusedRead('pdf_not_found', 'tab');
  if (tab.size > most) return refusedRead('pdf_too_large_for_server', `bytes-${tab.size}`);
  const { FILES } = env;
  if (!FILES) return refusedRead('files_unavailable', 'binding');
  const withFiles = { ...env, FILES };
  const stored = await documentBlobBytes(withFiles, documentId, tab.blob);
  if (!stored || (await blobKeyOf(stored)) !== tab.blob)
    return refusedRead('pdf_unreadable', 'stored-file-missing');
  const { state, rev } = await readLiveTabStateAt(env, PDF_LIVE_TAB, tabId);
  const live = PdfLiveChanges.load([state]);
  let file = stored;
  let notBaked: string | null = null;
  if (!PdfLiveChanges.isEmpty(live)) {
    const baked = await bakeInRoom(withFiles, documentId, stored, live);
    if (baked.ok) file = baked.bytes;
    else notBaked = baked.refusal;
  }
  return { ok: true, blob: tab.blob, state, stored, file, live, notBaked, rev };
}

/** Runs `work` on an engine started over the Worker's reader, closed after. */
export async function withAgentEngine<T>(
  work: (
    engine: PdfEngine,
    entry: typeof import('@livedoc/pdf-documents/agent-engine'),
  ) => Promise<T>,
): Promise<T> {
  const { workerReader: reader } = await import('@livedoc/pdf-documents/worker-reader');
  const entry = await import('@livedoc/pdf-documents/agent-engine');
  const engine = await entry.agentEngine(reader);
  try {
    return await work(engine, entry);
  } finally {
    await engine.close();
  }
}

/** The PDF tab as an agent reads it, or why not. */
export async function readPdfTabForAgent(
  env: FilesEnv,
  documentId: string,
  tabId: string,
  most = PDF_SERVER_READ_MAX_BYTES,
): Promise<PdfAgentReadAnswer> {
  const loaded = await loadPdfTab(env, documentId, tabId, most);
  if (!loaded.ok) return loaded;
  const { stored, file, live, notBaked, rev } = loaded;
  const read = await withAgentEngine((engine, { readPdfForAgents }) =>
    readPdfForAgents(engine, {
      stored,
      file,
      baked: file !== stored,
      liveChanges: live,
      mostPages: PDF_SERVER_READ_MAX_PAGES,
    }),
  );
  if (!read.ok) return refusedRead(read.refusal, 'engine');
  return { ok: true, reading: read.reading, notBaked, rev };
}

export type PdfPreviewAnswer =
  | {
      readonly ok: true;
      readonly png: Uint8Array<ArrayBuffer>;
      readonly pages: number;
      readonly rev: number;
    }
  | {
      readonly ok: false;
      readonly refusal: PdfAgentReadRefusal | 'page_not_found';
      readonly pages?: number;
    };

/** One page of the PDF tab as an agent sees it: drawn from the file as Download writes it, at `width` pixels. */
export async function previewPdfTabPage(
  env: FilesEnv,
  documentId: string,
  tabId: string,
  page: number,
  width: number,
  most = PDF_SERVER_READ_MAX_BYTES,
): Promise<PdfPreviewAnswer> {
  const loaded = await loadPdfTab(env, documentId, tabId, most);
  if (!loaded.ok) return loaded;
  const drawn = await withAgentEngine((engine, { previewPdfPage }) =>
    previewPdfPage(engine, loaded.file, page, width),
  );
  if (!drawn.ok) {
    const refused = refusedRead(drawn.refusal, 'engine');
    return drawn.pages === undefined ? refused : { ...refused, pages: drawn.pages };
  }
  return { ok: true, png: drawn.png, pages: drawn.pages, rev: loaded.rev };
}
