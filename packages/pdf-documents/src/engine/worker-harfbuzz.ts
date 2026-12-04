// The shaper as a Cloudflare Worker loads it (docs/specs/035-pdf-documents/signing.md "The signed file is checked by
// the room": the room sets the marks' words as the browser does). A Worker compiles no WebAssembly from bytes, so
// wrangler bundles HarfBuzz's binary as a compiled module, and the one function wrapper it would compile at run time
// (Emscripten's `addFunction`, for a `(i32) => void` free callback) is bundled prebuilt: harfbuzz-wrapper-vi.wasm is
// the module Emscripten builds for that signature, byte for byte. The patched harfbuzzjs (patches/harfbuzzjs@1.6.4)
// takes both from the hook below; without the hook (a browser, Node) it loads as it always has.
// oxlint-disable-next-line typescript/triple-slash-reference
/// <reference path="./worker-modules.d.ts" />
import harfbuzzBinary from 'harfbuzzjs/dist/harfbuzz.wasm';
import freeWrapper from './harfbuzz-wrapper-vi.wasm';
import type { HarfBuzzLoad } from './typesetter';

/** The hook the patched harfbuzzjs reads its Emscripten module argument from. */
export const HARFBUZZ_MODULE_HOOK = Symbol.for('harfbuzzjs.module');

type Imports = WebAssembly.Imports;
type Instantiated = (instance: WebAssembly.Instance, module: WebAssembly.Module) => void;

/** HarfBuzz instantiated from what wrangler bundled, once; a binary that does not instantiate fails the load. */
let loading: ReturnType<HarfBuzzLoad> | null = null;
export const workerHarfBuzz: HarfBuzzLoad = () => {
  if (loading) return loading;
  let failed: (reason: unknown) => void = () => {};
  // Emscripten waits on `done` alone: a failure is raced in beside it, or the load would wait for ever.
  const failure = new Promise<never>((_, reject) => (failed = reject));
  (globalThis as Record<symbol, unknown>)[HARFBUZZ_MODULE_HOOK] = {
    instantiateWasm(imports: Imports, done: Instantiated) {
      WebAssembly.instantiate(harfbuzzBinary, imports).then(
        (instance) => done(instance, harfbuzzBinary),
        failed,
      );
      return {};
    },
    wasmFunctionModule: (signature: string) => (signature === 'vi' ? freeWrapper : undefined),
  };
  loading = Promise.race([import('harfbuzzjs'), failure]);
  return loading;
};
