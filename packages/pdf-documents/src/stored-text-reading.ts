// The stored file's text for search, read once per stored file by the engine where the server may read it
// (docs/specs/035-pdf-documents/live-editing-and-storage.md "What the servers make"): every page's own text by its
// page's name, and whether the file holds a signature. Never the live changes: those are read where the search text
// is made (search-text.ts).
import { isReadRefusal, openForAgents } from './agent-reading';
import type { PdfEngine } from './engine-contract';
import type { StoredText, StoredTextRefusal } from './search-text';

export type StoredTextRead =
  | ({ readonly ok: true; readonly signed: boolean } & StoredText)
  | { readonly ok: false; readonly refusal: StoredTextRefusal };

export async function readStoredText(
  engine: PdfEngine,
  stored: Uint8Array<ArrayBuffer>,
): Promise<StoredTextRead> {
  const opened = await openForAgents(engine, stored);
  if (isReadRefusal(opened)) return opened;
  const texts: string[] = [];
  for (const [index] of opened.names.entries())
    texts.push((await engine.pageText(index))?.text ?? '');
  const signed = (await engine.signatures()).length > 0;
  return { ok: true, names: opened.names, texts, signed };
}
