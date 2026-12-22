// The stored file's text for search, read by the engine where the server may read it
// (docs/specs/035-pdf-documents/live-editing-and-storage.md "What the servers make"): the names of all its pages, the
// own text of a slice of them, where the next slice starts, and whether the file holds a signature. Never the live
// changes: those are read where the search text is made (search-text.ts).
import { isReadRefusal, openForAgents } from './agent-reading';
import type { PdfEngine } from './engine-contract';
import type { StoredText, StoredTextRefusal } from './search-text';

export type StoredTextRead =
  | ({
      readonly ok: true;
      readonly signed: boolean;
      /** The page to read next, by index; null once the slice reached the last page. */
      readonly next: number | null;
    } & StoredText)
  | { readonly ok: false; readonly refusal: StoredTextRefusal };

/**
 * Which pages to read: `most` of them from index `from`; every page where none is given. `between` runs after each page
 * but the last: where the reader shares its thread, what waits is answered there.
 */
export type StoredTextSlice = {
  readonly from: number;
  readonly most: number;
  readonly between?: () => Promise<void>;
};

/** The file's page names, and the texts of the pages `slice` names, in order. */
export async function readStoredText(
  engine: PdfEngine,
  stored: Uint8Array<ArrayBuffer>,
  slice: StoredTextSlice = { from: 0, most: Number.POSITIVE_INFINITY },
): Promise<StoredTextRead> {
  const opened = await openForAgents(engine, stored);
  if (isReadRefusal(opened)) return opened;
  const end = Math.min(opened.names.length, slice.from + slice.most);
  const texts: string[] = [];
  for (let index = slice.from; index < end; index += 1) {
    if (index > slice.from) await slice.between?.();
    texts.push((await engine.pageText(index))?.text ?? '');
  }
  const signed = (await engine.signatures()).length > 0;
  return {
    ok: true,
    names: opened.names,
    texts,
    signed,
    next: end < opened.names.length ? end : null,
  };
}
