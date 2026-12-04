// The shaper's Worker entry as Node's tests see it (vitest.config.ts aliases it here): Node cannot import a `.wasm`
// as a compiled module the way wrangler hands one to a Worker, and needs no help to load HarfBuzz, so there is none
// and the typesetter loads it its own way. wrangler bundles the real entry.
export const workerHarfBuzz = undefined;
