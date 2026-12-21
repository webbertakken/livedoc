// A text recognition worker (docs/specs/035-pdf-documents/scans.md "Recognising"): Tesseract's engine, compiled to
// WebAssembly, and the data of the languages asked for, each fetched once as a hashed file of LiveDoc's own origin. A
// page arrives as its pixels; it is made grey and its words answered as Tesseract's TSV. Nothing leaves the browser.
import type {
  RecognitionFailure,
  RecognitionRequest,
  RecognitionResponse,
} from './pdf-recognition-protocol';

type TessApi = {
  Init(dataPath: null, languages: string, oem: number): number;
  SetVariable(name: string, value: string): boolean;
  SetImageFile(exif: number, angle: number): number;
  SetSourceResolution(dpi: number): void;
  Recognize(monitor: null): number;
  GetTSVText(page: number): string;
  Clear(): void;
};

type TessModule = {
  FS: { writeFile(path: string, data: Uint8Array | string): void; unlink(path: string): void };
  TessBaseAPI: new () => TessApi;
};

const scope = self as unknown as {
  postMessage: (message: RecognitionResponse) => void;
  addEventListener: (type: 'message', fn: (e: MessageEvent<RecognitionRequest>) => void) => void;
};

// Tesseract's engine modes and page layouts: its neural network alone, and the page laid out by Tesseract itself.
const OEM_LSTM_ONLY = 1;
const PSM_AUTO = '3';
const INPUT = '/input';

// A WebAssembly module using one SIMD instruction: whether this browser runs the faster build.
const SIMD_PROBE = Uint8Array.of(
  0,
  97,
  115,
  109,
  1,
  0,
  0,
  0,
  1,
  5,
  1,
  96,
  0,
  1,
  123,
  3,
  2,
  1,
  0,
  10,
  10,
  1,
  8,
  0,
  65,
  0,
  253,
  15,
  253,
  98,
  11,
);

// The engine's two builds, each its script and its WebAssembly, the binary emitted as a hashed file of its own.
const SIMD_WASM = new URL(
  '../../node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm',
  import.meta.url,
);
const PLAIN_WASM = new URL(
  '../../node_modules/tesseract.js-core/tesseract-core-lstm.wasm',
  import.meta.url,
);

async function engine(): Promise<TessModule> {
  const simd = WebAssembly.validate(SIMD_PROBE);
  const loaded = simd
    ? await import('tesseract.js-core/tesseract-core-simd-lstm.js')
    : await import('tesseract.js-core/tesseract-core-lstm.js');
  const wasm = (simd ? SIMD_WASM : PLAIN_WASM).href;
  return (await loaded.default({ locateFile: () => wasm })) as TessModule;
}

/** Whether the browser's cache answered `url`: nothing crossed the network for it. */
const fromCache = (url: string): boolean => {
  const timing = performance.getEntriesByName(url).at(-1) as PerformanceResourceTiming | undefined;
  return timing?.transferSize === 0;
};

async function dataOf(url: string): Promise<Uint8Array> {
  const response = await fetch(url);
  if (!response.ok || !response.body) throw new Error(`language data answered ${response.status}`);
  // Served gzipped as a file of its own; a server that sends it decoded hands over the data itself.
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes;
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** A page's pixels as a grey PGM file: what Tesseract reads in, one byte a pixel. */
function greyFile(rgba: Uint8ClampedArray, width: number, height: number): Uint8Array {
  const header = new TextEncoder().encode(`P5\n${width} ${height}\n255\n`);
  const file = new Uint8Array(header.length + width * height);
  file.set(header);
  for (let pixel = 0, at = header.length; pixel < width * height; pixel += 1, at += 1) {
    const r = rgba[pixel * 4]!;
    const g = rgba[pixel * 4 + 1]!;
    const b = rgba[pixel * 4 + 2]!;
    const alpha = rgba[pixel * 4 + 3]! / 255;
    // Over white paper, as the page is drawn.
    file[at] = Math.round(255 - alpha * (255 - (r * 299 + g * 587 + b * 114) / 1000));
  }
  return file;
}

const failureOf = (error: unknown): RecognitionFailure =>
  error instanceof RangeError || /memory/i.test(String(error)) ? 'memory' : 'page';

let module: TessModule | null = null;
let api: TessApi | null = null;

async function load(
  languages: readonly { code: string; url: string }[],
): Promise<{ bytes: number; cached: boolean }> {
  module ??= await engine();
  let bytes = 0;
  for (const { code, url } of languages) {
    const data = await dataOf(url);
    bytes += data.length;
    module.FS.writeFile(`./${code}.traineddata`, data);
  }
  api = new module.TessBaseAPI();
  if (api.Init(null, languages.map(({ code }) => code).join('+'), OEM_LSTM_ONLY) !== 0)
    throw new Error('the engine did not start');
  api.SetVariable('tessedit_pageseg_mode', PSM_AUTO);
  return { bytes, cached: languages.every(({ url }) => fromCache(url)) };
}

function recognise(rgba: Uint8ClampedArray, width: number, height: number, dpi: number): string {
  if (!module || !api) throw new Error('not loaded');
  module.FS.writeFile(INPUT, greyFile(rgba, width, height));
  try {
    // Never turned: Tesseract finds skewed lines itself, and its boxes stay the page's own.
    api.SetImageFile(1, 0);
    api.SetSourceResolution(dpi);
    api.Recognize(null);
    return api.GetTSVText(0);
  } finally {
    api.Clear();
    module.FS.unlink(INPUT);
  }
}

scope.addEventListener('message', ({ data }) => {
  if (data.kind === 'load') {
    void load(data.languages).then(
      ({ bytes, cached }) => scope.postMessage({ id: data.id, kind: 'loaded', bytes, cached }),
      (error: unknown) =>
        scope.postMessage({
          id: data.id,
          kind: 'failed',
          failure: failureOf(error) === 'memory' ? 'memory' : 'load',
        }),
    );
    return;
  }
  try {
    const tsv = recognise(data.rgba, data.width, data.height, data.dpi);
    scope.postMessage({ id: data.id, kind: 'recognised', tsv });
  } catch (error) {
    scope.postMessage({ id: data.id, kind: 'failed', failure: failureOf(error) });
  }
});
