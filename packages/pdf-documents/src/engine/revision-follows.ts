// Whether one addition to a PDF, as signature-tail-read.ts read it, follows the file before it as every reader sees it
// (docs/specs/035-pdf-documents/signing.md "The signed file is checked by the room", "What came after a signature is
// said whole"): its cross-reference section lists its own objects, each once and where it is, and its trailer names
// the same document. Anything a reader might take another way is found by name. Pure.
import type { SyntaxDict } from './pdf-syntax-read';
import type { TailRead } from './signature-tail-read';
import { sameValue } from './syntax-values';

export type Revision = Extract<TailRead, { ok: true }>;

/** The file's last `startxref`, where an addition's `/Prev` must point. */
export function lastStartxref(file: Uint8Array): number | null {
  const end = String.fromCharCode(...file.subarray(Math.max(0, file.length - 1024)));
  const found = /startxref\s+(\d+)\s+%%EOF\s*$/.exec(end);
  return found ? Number(found[1]) : null;
}

/**
 * What is wrong with how the revision, which begins at `base`, lists the objects written in it; null for nothing. The
 * entries that free an object or say it is packed in another are the caller's to judge.
 */
export function listingFault(
  { objects, entries, startxref, xrefAt, listing }: Revision,
  base: number,
): 'startxref' | 'xref-into-bake' | 'xref' | 'unlisted-object' | null {
  if (startxref !== xrefAt) return 'startxref';
  const listed = new Set<number>();
  for (const entry of entries) {
    if (entry.kind !== 'used') continue;
    if (entry.offset < base) return 'xref-into-bake';
    const object = objects.get(entry.number);
    if (
      !object ||
      listed.has(entry.number) ||
      object.offset !== entry.offset ||
      object.generation !== entry.generation
    )
      return 'xref';
    listed.add(entry.number);
  }
  // The stream that lists the others need not list itself (ISO 32000-2, 7.5.8.2).
  const unlisted = [...objects.keys()].some((number) => number !== listing && !listed.has(number));
  return unlisted ? 'unlisted-object' : null;
}

const OWN_KEYS = ['Size', 'Prev', 'ID'];
const XREF_STREAM_KEYS = ['Type', 'W', 'Index', 'Filter', 'DecodeParms', 'Length'];

/**
 * Whether the revision's trailer follows `file`, whose trailer is `before`, naming the same document, no more; each
 * key `free` names may say another thing, for the caller to judge.
 */
export function trailerFollows(
  revision: Revision,
  before: SyntaxDict,
  file: Uint8Array,
  free: readonly string[] = [],
): boolean {
  const { trailer, objects, listing, hybrid } = revision;
  const own = new Set([
    ...OWN_KEYS,
    ...free,
    ...(listing !== null && !hybrid ? XREF_STREAM_KEYS : []),
    ...(hybrid ? ['XRefStm'] : []),
  ]);
  const foreign = [...trailer.entries.keys()].filter((key) => !own.has(key));
  const always = ['Root', 'Info', 'Encrypt'].filter((key) => !own.has(key));
  const prev = trailer.entries.get('Prev');
  const size = trailer.entries.get('Size');
  const ids = trailer.entries.get('ID');
  const idsBefore = before.entries.get('ID');
  return (
    foreign.every((key) => always.includes(key)) &&
    always.every((key) => sameValue(trailer.entries.get(key), before.entries.get(key))) &&
    prev?.kind === 'number' &&
    prev.value === lastStartxref(file) &&
    size?.kind === 'number' &&
    size.value > Math.max(0, ...objects.keys()) &&
    (free.includes('ID') ||
      idsBefore?.kind !== 'array' ||
      (ids?.kind === 'array' &&
        ids.items.length === 2 &&
        sameValue(ids.items[0], idsBefore.items[0])))
  );
}
