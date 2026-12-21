// A PDF past the server's cap (docs/specs/035-pdf-documents/agents.md "What a view reads"): where the api answers
// `pdf_too_large_for_server`, the file is read on this machine with the same engine, its live changes baked in as a
// download bakes them here, and given as the same view or the same page's picture. Any other answer stands.
import {
  pdfTabOf,
  PDF_VIEW_REFUSAL_WORDS,
  VerbRefusal,
  type PdfView,
  type VerbContext,
} from '@livedoc/agent-verbs';
import { pdfView } from '@livedoc/document-views';
import { PdfLiveChanges, type PdfEngine } from '@livedoc/pdf-documents';
import { readPdfBake } from '../link/native/pdf-bake';

export type PdfViewHereInput = {
  doc: string;
  view?: PdfView;
  tab?: string;
  pages?: string;
  q?: string;
  budget?: number;
};

/** The view the api reads, else the one read here where the file is past what the server reads. */
export async function pdfViewOrHere(
  ctx: VerbContext,
  input: PdfViewHereInput,
  viaApi: () => Promise<{ text: string }>,
): Promise<{ text: string }> {
  try {
    return await viaApi();
  } catch (error) {
    if (!(error instanceof VerbRefusal) || error.code !== 'pdf_too_large_for_server') throw error;
  }
  ctx.notice('The PDF is past what the server reads: reading it on this machine.');
  return pdfViewHere(ctx, input);
}

type AgentEntry = typeof import('@livedoc/pdf-documents/agent-engine');

/** Runs `work` on an engine over Node's reader, closed after. */
async function withEngineHere<T>(work: (engine: PdfEngine, entry: AgentEntry) => Promise<T>) {
  const entry = await import('@livedoc/pdf-documents/agent-engine');
  const { nodeReader } = await import('@livedoc/pdf-documents/node-reader');
  const engine = await entry.agentEngine(nodeReader);
  try {
    return await work(engine, entry);
  } finally {
    await engine.close();
  }
}

/** A file this machine cannot open, named as the api names it. */
const unopened = (refusal: 'pdf_protected' | 'pdf_unreadable') =>
  new VerbRefusal({
    status: 422,
    code: refusal,
    message: PDF_VIEW_REFUSAL_WORDS[refusal]!,
    hint: 'open it in LiveDoc',
  });

/** The view read on this machine: the bake made here, read by the engine over Node's reader. */
export async function pdfViewHere(
  ctx: VerbContext,
  input: PdfViewHereInput,
): Promise<{ text: string }> {
  const started = Date.now();
  const { document, tab } = await pdfTabOf(ctx, input.doc, input.tab);
  const bake = await readPdfBake(ctx, { documentId: document.id, tabId: tab.id });
  const read = await withEngineHere((engine, { readPdfForAgents }) =>
    readPdfForAgents(engine, {
      stored: bake.storedBytes,
      file: bake.bytes,
      baked: bake.kind === 'baked',
      liveChanges: PdfLiveChanges.load([bake.state]),
    }),
  );
  if (!read.ok) throw unopened(read.refusal);
  const view = input.view ?? 'overview';
  const answer = pdfView(
    view,
    { name: document.name, rev: bake.rev, reading: read.reading, notBaked: bake.refusal },
    {
      door: 'cli',
      ...(input.budget !== undefined ? { budget: input.budget } : {}),
      ...(input.pages !== undefined ? { pages: input.pages } : {}),
      ...(input.q !== undefined ? { q: input.q } : {}),
    },
  );
  if (!answer.ok)
    throw new VerbRefusal({
      status: 400,
      code: 'invalid_value',
      message: answer.message,
      hint: 'livedoc pdf view <doc> text --pages 3-7, or find --q "words"',
    });
  ctx.log(
    `pdf view-here ${document.id} name=${view} pages=${read.reading.pages.length} chars=${answer.text.length} ms=${Date.now() - started}`,
  );
  return { text: answer.text };
}

/** Page `page` drawn on this machine from the bake made here, as the api's preview draws it; or why not. */
export async function pdfPageHere(
  ctx: VerbContext,
  ref: { documentId: string; tabId: string },
  page: number,
  width: number | undefined,
): Promise<{ png: Uint8Array<ArrayBuffer>; pages: number }> {
  ctx.notice('The PDF is past what the server reads: drawing the page on this machine.');
  const bake = await readPdfBake(ctx, ref);
  const drawn = await withEngineHere((engine, { previewPdfPage }) =>
    previewPdfPage(engine, bake.bytes, page, width),
  );
  if (drawn.ok) return drawn;
  if (drawn.refusal !== 'page_not_found') throw unopened(drawn.refusal);
  throw new VerbRefusal({
    status: 404,
    code: 'page_not_found',
    message: `The PDF has ${drawn.pages} ${drawn.pages === 1 ? 'page' : 'pages'}; page ${page} is none of them.`,
    hint: 'livedoc pdf view <doc> shows how many pages it has',
  });
}
