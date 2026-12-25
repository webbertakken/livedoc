// The engine as the api and the CLI start it for an agent's view (docs/specs/035-pdf-documents/agents.md "What a view
// reads"): over the reader their runtime starts (`worker-reader` in a Worker, `node-reader` under Node), then the
// reading of the file as Download writes it. Loaded only on an agent's path.
import type { PdfEngine } from '../engine-contract';
import { pdfEngineOver } from './engine';
import type { ReaderLoad } from './text-rewrite';

export {
  readPdfForAgents,
  type PdfAgentRead,
  type PdfAgentReading,
  type PdfAgentReadInput,
} from '../agent-reading';
export { heldToAsks, PdfAsksTooMuch, serverEngine } from './server-engine';

/** An engine over the reader `load` starts, on a person's own machine; a server's is `serverEngine`. The caller closes it. */
export async function agentEngine(load: ReaderLoad): Promise<PdfEngine> {
  return pdfEngineOver(await load());
}
export { previewPdfPage, type PdfPagePreview } from '../agent-preview';
export { readStoredText, type StoredTextRead, type StoredTextSlice } from '../stored-text-reading';
export {
  readPdfForChangeset,
  type PdfChangesetRead,
  type PdfChangesetReading,
} from '../agent-changesets/changeset-reading';
