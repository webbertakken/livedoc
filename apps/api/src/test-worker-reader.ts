// The reader's Worker entry as Node's tests see it (vitest.config.ts aliases it here): Node cannot import a `.wasm`
// as a compiled module the way wrangler hands one to a Worker, so the reader starts from the dependency's binary, the
// same one wrangler bundles. wrangler bundles the real entry.
export {
  forgetNodeReader as forgetWorkerReader,
  nodeReader as workerReader,
} from '@livedoc/pdf-documents/node-reader';
