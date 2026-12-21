// What an agent reads of a PDF tab (docs/specs/035-pdf-documents/agents.md "What a view reads"): the stored file and
// the live changes the room holds, baked as Download bakes them where the room can, read by the engine in this Worker
// with LiveDoc's own marks, threads, field values and recognised words from the live changes. The engine, the writer
// and the reader load only on this path.
import { blobKeyOf } from '@livedoc/document';
import {
  PDF_SERVER_READ_MAX_BYTES,
  PdfLiveChanges,
  type PdfAgentReading,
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

type FilesEnv = DocumentEnv & { readonly FILES?: R2Bucket };

/** The PDF tab as an agent reads it, or why not. */
export async function readPdfTabForAgent(
  env: FilesEnv,
  documentId: string,
  tabId: string,
  most = PDF_SERVER_READ_MAX_BYTES,
): Promise<PdfAgentReadAnswer> {
  const refused = (refusal: PdfAgentReadRefusal, found: string): PdfAgentReadAnswer => {
    console.warn(`[pdf] view-refused name=${refusal} found=${found}`);
    return { ok: false, refusal };
  };
  const tab = await storedPdfTab(env, documentId, tabId);
  if (!tab) return refused('pdf_not_found', 'tab');
  if (tab.size > most) return refused('pdf_too_large_for_server', `bytes-${tab.size}`);
  const { FILES } = env;
  if (!FILES) return refused('files_unavailable', 'binding');
  const withFiles = { ...env, FILES };
  const stored = await documentBlobBytes(withFiles, documentId, tab.blob);
  if (!stored || (await blobKeyOf(stored)) !== tab.blob)
    return refused('pdf_unreadable', 'stored-file-missing');
  const { state, rev } = await readLiveTabStateAt(env, PDF_LIVE_TAB, tabId);
  const live = PdfLiveChanges.load([state]);
  let file = stored;
  let notBaked: string | null = null;
  if (!PdfLiveChanges.isEmpty(live)) {
    const baked = await bakeInRoom(withFiles, documentId, stored, live);
    if (baked.ok) file = baked.bytes;
    else notBaked = baked.refusal;
  }
  const { workerReader: reader } = await import('@livedoc/pdf-documents/worker-reader');
  const { agentEngine, readPdfForAgents } = await import('@livedoc/pdf-documents/agent-engine');
  const engine = await agentEngine(reader);
  let read: Awaited<ReturnType<typeof readPdfForAgents>>;
  try {
    read = await readPdfForAgents(engine, {
      stored,
      file,
      baked: file !== stored,
      liveChanges: live,
    });
  } finally {
    await engine.close();
  }
  if (!read.ok) return refused(read.refusal, 'engine');
  return { ok: true, reading: read.reading, notBaked, rev };
}
