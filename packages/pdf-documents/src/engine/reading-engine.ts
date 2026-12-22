// The engine as a page is first read (docs/specs/035-pdf-documents/performance.md "The first pages"): the file opened
// and its pages drawn by the reader alone, while all else the engine does (writing, signatures, fields, comparing)
// is code still to load. That code is asked for by the first call that needs it, never ahead: a worker thread loads code
// by standing still for it, and until then a person scrolls through pages that must be drawn. It takes over the reader
// with the file open in it, so the file is parsed once, and from then on every call is its.
import type { PdfEngine, PdfEngineLog, PdfOpened } from '../engine-contract';
import { drawnPixels } from './draw-page';
import { engineLines } from './engine-lines';
import { PdfReader, type Pdfium } from './reader';

/** What the whole engine takes over: the reader, and what opening the file answered; null where none was opened. */
export type ReadingHeld = {
  readonly reader: PdfReader;
  readonly file: { readonly bytes: Uint8Array<ArrayBuffer>; readonly opened: PdfOpened } | null;
};

/** Loads the whole engine's code; what it answers makes the engine over what was held. */
export type LoadWholeEngine = () => Promise<(held: ReadingHeld) => PdfEngine>;

export function readingEngine(
  pdfium: Pdfium,
  loadWhole: LoadWholeEngine,
  log: PdfEngineLog = () => {},
): PdfEngine {
  const reader = new PdfReader(pdfium);
  const { said, stepped } = engineLines(log);
  let file: ReadingHeld['file'] = null;
  let whole: PdfEngine | null = null;
  let loading: Promise<Awaited<ReturnType<LoadWholeEngine>>> | null = null;

  const load = () => {
    if (loading) return loading;
    const started = Date.now();
    log('[pdf] whole-engine-asked');
    const asked = loadWhole();
    asked.then(
      () => log(`[pdf] whole-engine-loaded ms=${Date.now() - started}`),
      () => {
        // Asked again by the next call that needs it.
        loading = null;
        log('[pdf] whole-engine-failed');
      },
    );
    return (loading = asked);
  };
  /** The whole engine, made over what this one holds once its code is in. */
  const taken = async (): Promise<PdfEngine> => {
    const make = await load();
    return (whole ??= make({ reader, file }));
  };

  const reading: Partial<PdfEngine> = {
    open: async (bytes) => {
      const opened = reader.open(bytes);
      file = { bytes, opened };
      if (opened.ok && opened.document.scripts > 0)
        log(`[pdf] script-ignored count=${opened.document.scripts}`);
      return said(reader, opened);
    },
    drawPage: async (index, scale, turns, hidden, look) => {
      // A layer hidden is drawn from a copy of the file, which only the whole engine writes.
      if (hidden) return (await taken()).drawPage(index, scale, turns, hidden, look);
      return stepped(reader, reader.drawPage(index, scale, undefined, turns, look));
    },
    givePixels: async (pixels) => drawnPixels.give(pixels),
    heldBytes: async () => reader.heldBytes(),
    close: async () => {
      reader.close();
      file = null;
    },
  };

  // Every call by its name: the reading ones answered here until the whole engine is there, the rest wait for it.
  return new Proxy({} as PdfEngine, {
    get: (_none, name) => {
      // Handed out of an async function, an engine is asked whether it is a promise: it is none.
      if (typeof name !== 'string' || name === 'then') return undefined;
      const method = name as keyof PdfEngine;
      return async (...args: unknown[]) => {
        const by = whole ?? (reading[method] ? reading : await taken());
        return (by[method] as (...args: unknown[]) => Promise<unknown>)(...args);
      };
    },
  });
}
