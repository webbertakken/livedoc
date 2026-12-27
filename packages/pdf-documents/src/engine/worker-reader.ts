// The reader as a Cloudflare Worker starts it (docs/specs/035-pdf-documents/editing-text.md "In the file"; signing.md
// "The signed file is checked by the room"): a Worker compiles no WebAssembly from bytes, so wrangler bundles the
// reader's binary as a compiled module and it is instantiated from that. The api imports this entry only on the bake's
// path, and it is started once, and only by a bake that holds an edited text box.
// oxlint-disable-next-line typescript/triple-slash-reference
/// <reference path="./worker-modules.d.ts" />
import pdfiumBinary from '@embedpdf/pdfium/pdfium.wasm';
import { init } from '@embedpdf/pdfium';
import { PDF_SERVER_ENGINE_MAX_BYTES } from '../limits';
import { startWithin } from './reader-memory';
import type { ReaderLoad } from './text-rewrite';

let loading: ReturnType<ReaderLoad> | null = null;

export const workerReader: ReaderLoad = () => {
  loading ??= startWithin(init, pdfiumBinary, PDF_SERVER_ENGINE_MAX_BYTES);
  // A load that failed is tried again by the next, never held as the answer.
  loading.catch(() => (loading = null));
  return loading;
};

/** Lets go of a reader that failed inside a call: it answers nothing sound from then on, so the next one starts anew. */
export const forgetWorkerReader = (): void => {
  loading = null;
};
