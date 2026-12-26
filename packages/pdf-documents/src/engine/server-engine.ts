// The engine as a server runs it (docs/specs/035-pdf-documents/performance.md "What a file asks for"): whatever file it
// is handed, by whichever call, is counted first, and one that asks too much throws `PdfAsksTooMuch` before the reader
// has it. A page is drawn only within the ceiling on drawing.
import type { PdfEngine, PdfOpened } from '../engine-contract';
import type { PdfAskCeilings, PdfAskedOf } from '../file-asks/budget';
import { pdfAsks, type PdfAsks } from '../file-asks/asks';
import { PDF_SERVER_ASKS, PDF_SERVER_COPY_MAX_BYTES } from '../limits';
import { PageName } from '../page-name';
import { pdfEngineOver } from './engine';
import { openCopyOf } from './open-copy';
import type { ReaderLoad } from './text-rewrite';

/** A file asks for more than a server gives one file: of what, and how much was found by then. */
export class PdfAsksTooMuch extends Error {
  readonly what: PdfAskedOf;
  readonly found: number;
  constructor(what: PdfAskedOf, found: number) {
    super(`the file asks too much: ${what}`);
    this.name = 'PdfAsksTooMuch';
    this.what = what;
    this.found = found;
  }
}

/** What `bytes` ask for; throws `PdfAsksTooMuch` where that is more than `ceilings`. */
export function heldToAsks(bytes: Uint8Array, ceilings: PdfAskCeilings = PDF_SERVER_ASKS): PdfAsks {
  const read = pdfAsks(bytes, ceilings);
  if (!read.ok) throw new PdfAsksTooMuch(read.what, read.found);
  return read.asks;
}

const DRAWS = new Set<string>(['drawPage', 'drawShrunkPage', 'drawTile']);

/**
 * What of a file is read: all its pages, so that their content is held to its ceiling before any is; or some, so that
 * it is held to it as each is come to.
 */
export type PagesRead = 'all' | 'some';

/** An engine over the reader `load` starts, held to `ceilings`; the caller closes it. */
export async function serverEngine(
  load: ReaderLoad,
  pages: PagesRead = 'all',
  ceilings: PdfAskCeilings = PDF_SERVER_ASKS,
): Promise<PdfEngine> {
  const most = ceilings['file-content'];
  const counted = pages === 'all' ? ceilings : { ...ceilings, 'file-content': Infinity };
  const reader = await load();
  const engine = pdfEngineOver(reader);
  let open: { readonly asks: PdfAsks; readonly names: readonly PageName[] } | null = null;
  let content = 0;

  const opened = async (bytes: Uint8Array<ArrayBuffer>): Promise<PdfOpened> => {
    open = null;
    content = 0;
    let asks = heldToAsks(bytes, counted);
    // What only the reader can tell, it tells before any page is loaded: an encrypted file's streams, and which of
    // an object's writings holds. A file too large to be held twice is left to the reader's own limits.
    if ((asks.encrypted || asks.rewritten) && bytes.length <= PDF_SERVER_COPY_MAX_BYTES) {
      const copy = openCopyOf(reader, bytes);
      if (copy) asks = heldToAsks(copy, counted);
    }
    const answer = await engine.open(bytes);
    if (!answer.ok) return answer;
    open = { asks, names: answer.pages.map(({ name }) => name) };
    return answer;
  };
  const pageAt = (index: unknown): number => {
    const name = typeof index === 'number' ? open?.names[index] : undefined;
    return name ? (PageName.objectNumber(name) ?? -1) : -1;
  };
  const mayDraw = (index: unknown): void => {
    const work = open?.asks.drawing(pageAt(index)) ?? 0;
    if (work > ceilings.drawing) throw new PdfAsksTooMuch('drawing', work);
  };
  const mayRead = (index: unknown): void => {
    content += open?.asks.content(pageAt(index)) ?? 0;
    if (content > most) throw new PdfAsksTooMuch('file-content', content);
  };

  return new Proxy(engine, {
    get(target, key) {
      if (key === 'open') return opened;
      const call: unknown = Reflect.get(target, key, target);
      if (typeof call !== 'function') return call;
      return async (...given: unknown[]): Promise<unknown> => {
        for (const one of given) if (one instanceof Uint8Array) heldToAsks(one, counted);
        if (key === 'pageText') mayRead(given[0]);
        if (typeof key === 'string' && DRAWS.has(key)) mayDraw(given[0]);
        return (call as (...all: unknown[]) => unknown).apply(target, given);
      };
    },
  });
}
