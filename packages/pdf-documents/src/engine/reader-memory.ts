// The reader started with an end to its memory (docs/specs/035-pdf-documents/performance.md "What a file asks for"): past
// it the reader is told there is none, so its own call fails and whoever runs it goes on.
import type { init, WrappedPdfiumModule } from '@embedpdf/pdfium';

type Grow = (bytes: number) => boolean;
type Instantiated = (instance: WebAssembly.Instance, module: WebAssembly.Module) => void;

/** Emscripten takes up to a fifth more than it is asked for. */
const TAKEN_FOR_ASKED = 1.2;

/** The reader's imports, growing no further than `most` bytes. */
export function heldTo(imports: WebAssembly.Imports, most: number): WebAssembly.Imports {
  return Object.fromEntries(
    Object.entries(imports).map(([space, functions]) => {
      const grow = functions['emscripten_resize_heap'] as Grow | undefined;
      if (!grow) return [space, functions];
      const held: Grow = (bytes) => (bytes >>> 0) * TAKEN_FOR_ASKED <= most && grow(bytes);
      return [space, { ...functions, emscripten_resize_heap: held }];
    }),
  );
}

/** Starts the reader by `start`, the package's own, on its compiled `binary`, within `most` bytes. */
export async function startWithin(
  start: typeof init,
  binary: WebAssembly.Module,
  most: number,
): Promise<WrappedPdfiumModule> {
  let failed: (reason: unknown) => void = () => {};
  // Emscripten waits on `done` alone: a failure is raced in beside it, or the load would wait for ever.
  const failure = new Promise<never>((_, reject) => (failed = reject));
  const started = start({
    instantiateWasm(imports: WebAssembly.Imports, done: Instantiated) {
      WebAssembly.instantiate(binary, heldTo(imports, most)).then(
        (instance) => done(instance, binary),
        failed,
      );
      return {};
    },
    // Emscripten hands the instance and its module to `done`; the package types the hook otherwise.
  } as unknown as Parameters<typeof init>[0]);
  const pdfium = await Promise.race([started, failure]);
  pdfium.PDFiumExt_Init();
  return pdfium;
}
