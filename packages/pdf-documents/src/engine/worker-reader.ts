// The reader as a Cloudflare Worker starts it (docs/specs/035-pdf-documents/editing-text.md "In the file"; signing.md
// "The signed file is checked by the room"): a Worker compiles no WebAssembly from bytes, so wrangler bundles the
// reader's binary as a compiled module and it is instantiated from that. The api imports this entry only on the bake's
// path, and it is started once, and only by a bake that holds an edited text box.
// oxlint-disable-next-line typescript/triple-slash-reference
/// <reference path="./worker-modules.d.ts" />
import pdfiumBinary from '@embedpdf/pdfium/pdfium.wasm';
import { init } from '@embedpdf/pdfium';
import type { ReaderLoad } from './text-rewrite';

type Instantiated = (instance: WebAssembly.Instance, module: WebAssembly.Module) => void;

let loading: ReturnType<ReaderLoad> | null = null;

export const workerReader: ReaderLoad = () => {
  if (loading) return loading;
  let failed: (reason: unknown) => void = () => {};
  // Emscripten waits on `done` alone: a failure is raced in beside it, or the load would wait for ever.
  const failure = new Promise<never>((_, reject) => (failed = reject));
  const started = init({
    instantiateWasm(imports: WebAssembly.Imports, done: Instantiated) {
      WebAssembly.instantiate(pdfiumBinary, imports).then(
        (instance) => done(instance, pdfiumBinary),
        failed,
      );
      return {};
    },
    // Emscripten hands the instance and its module to `done`; the package types the hook otherwise.
  } as unknown as Parameters<typeof init>[0]).then((pdfium) => {
    pdfium.PDFiumExt_Init();
    return pdfium;
  });
  loading = Promise.race([started, failure]);
  loading.catch(() => (loading = null));
  return loading;
};
