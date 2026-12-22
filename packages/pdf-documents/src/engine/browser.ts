// The engine in a browser (docs/specs/035-pdf-documents/security.md "The boundary"): started inside a worker thread,
// the reader's binary fetched as a hashed asset of the app that bundles this entry, from LiveDoc's own origin. The
// worker asks the network for nothing else but the mark faces and their shaper, LiveDoc's own assets too, and only
// when a bake's marks need them (marks.md "Loading").
import type { PdfEngine, PdfEngineLog } from '../engine-contract';
import { fetchMarkFace } from './fetch-mark-face';
import { startReader } from './reader';
import { readingEngine } from './reading-engine';
import type { JpegEncode } from './reduce-pictures';

export { fetchMarkFace } from './fetch-mark-face';

/** RGBA pixels as a JPEG, by the worker's own canvas; null where it has none or makes another kind. */
export const canvasJpeg: JpegEncode = async (rgba, width, height, quality) => {
  if (typeof OffscreenCanvas === 'undefined') return null;
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.putImageData(new ImageData(new Uint8ClampedArray(rgba), width, height), 0, 0);
  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: quality / 100 });
  return blob.type === 'image/jpeg' ? new Uint8Array(await blob.arrayBuffer()) : null;
};

/** The reader's binary did not load: a failure with a name of its own, since only a failure's name is logged. */
export class ReaderNotLoaded extends Error {
  override readonly name = 'ReaderNotLoaded';
}

/**
 * Starts the engine where it runs: fetches the reader's binary, then starts the reader from it. Until its first page
 * is drawn it is the reader alone (reading-engine.ts); what else it does is code of its own, loaded then. `log` takes
 * what the engine decides.
 */
export async function startPdfEngine(log?: PdfEngineLog): Promise<PdfEngine> {
  const answer = await fetch(new URL('@embedpdf/pdfium/pdfium.wasm', import.meta.url));
  if (!answer.ok) throw new ReaderNotLoaded(`the reader's binary did not load: ${answer.status}`);
  const pdfium = await startReader(await answer.arrayBuffer());
  return readingEngine(
    pdfium,
    async () => {
      const { pdfEngineOver } = await import('./engine');
      return (held) => pdfEngineOver(pdfium, undefined, log, fetchMarkFace, canvasJpeg, held);
    },
    log,
  );
}
