// The objects the saves after a signature wrote (docs/specs/035-pdf-documents/signing.md "What came after a signature
// is said whole"): each addition after the signed bytes read strictly by LiveDoc's own reader, and every object it
// changes, adds or frees named by its number. What the additions hold is then read by the writer, whose reading must
// agree with this one's. Anything that could be read another way makes the whole unread, by name: it is never guessed.
import { PDF, PdfRef, PdfStream, type PdfObject } from '@libpdf/core';
import { PDF_LATER_REVISIONS_MAX, PDF_LATER_REVISIONS_MAX_BYTES } from '../limits';
import { packedObjects } from './object-stream-read';
import { Refused, type SyntaxDict, type SyntaxValue } from './pdf-syntax-read';
import { listingFault, trailerFollows } from './revision-follows';
import { readSignatureTail } from './signature-tail-read';
import { sameBytes, sameValue, syntaxOf } from './syntax-values';

/** The signed version and the stored file as the writer reads them, and the objects that differ between the two. */
export type LaterRevisions = {
  readonly before: PDF;
  readonly now: PDF;
  /** Each object changed, added or freed after the signature. */
  readonly moved: ReadonlySet<number>;
  /** Those of them that only list or pack the others. */
  readonly bearing: ReadonlySet<number>;
};

type Written = { readonly value: SyntaxValue; readonly stream: Uint8Array | null } | 'freed';

/** Why the additions could not be read. */
class Unreadable extends Error {}

const opened = async (bytes: Uint8Array, password: string | null): Promise<PDF> => {
  let pdf: PDF;
  try {
    pdf = await PDF.load(bytes, password === null ? undefined : { credentials: password });
  } catch {
    throw new Unreadable('writer');
  }
  // A file read by looking for its objects may hold others for another reader.
  if (!pdf.isAuthenticated || pdf.recoveredViaBruteForce) throw new Unreadable('recovered');
  return pdf;
};

/** Every object the additions after `end` write or free, as the last of them leaves it. */
async function writtenAfter(
  file: Uint8Array,
  end: number,
  trailer: SyntaxDict,
): Promise<{ written: ReadonlyMap<number, Written>; bearing: ReadonlySet<number> }> {
  const written = new Map<number, Written>();
  const bearing = new Set<number>();
  let base = end;
  let before = trailer;
  for (let revision = 1; base < file.length; revision += 1) {
    if (revision > PDF_LATER_REVISIONS_MAX) throw new Unreadable('revisions');
    const read = await readSignatureTail(file.subarray(base), base);
    if (!read.ok) throw new Unreadable(read.found);
    const fault = listingFault(read, base);
    if (fault) throw new Unreadable(fault);
    // Another information dictionary is judged by what it says (later-metadata.ts); the file's own number says nothing.
    if (!trailerFollows(read, before, file.subarray(0, base), ['Info', 'ID']))
      throw new Unreadable('trailer');
    // The streams that list and pack the objects say nothing of the document themselves.
    if (read.listing !== null) bearing.add(read.listing);
    const numbered = new Set(read.entries.map(({ number }) => number));
    if (numbered.size !== read.entries.length) throw new Unreadable('xref');
    const packs = new Map<number, Awaited<ReturnType<typeof packedObjects>>>();
    for (const entry of read.entries) {
      if (entry.kind !== 'compressed') continue;
      const holder = read.objects.get(entry.holder);
      if (!holder) throw new Unreadable('object-stream');
      if (!packs.has(entry.holder))
        packs.set(entry.holder, await packedObjects(holder, PDF_LATER_REVISIONS_MAX_BYTES));
      const packed = packs.get(entry.holder)?.[entry.index];
      if (packed?.number !== entry.number || read.objects.has(entry.number))
        throw new Unreadable('object-stream');
      bearing.add(entry.holder);
      written.set(entry.number, { value: packed.value, stream: null });
    }
    for (const [holder, packed] of packs)
      if (packed?.some(({ number }) => !listedIn(read.entries, number, holder)))
        throw new Unreadable('object-stream');
    for (const entry of read.entries)
      if (entry.kind === 'free' && entry.number !== 0) written.set(entry.number, 'freed');
    for (const [number, { value, stream, generation }] of read.objects) {
      if (generation !== 0) throw new Unreadable('generation');
      // A list that doesn't list itself is no object of the file: whatever its number named still stands.
      if (numbered.has(number)) written.set(number, { value, stream });
    }
    before = read.trailer;
    base += read.end;
  }
  return { written, bearing };
}

const listedIn = (
  entries: readonly { kind: string; number: number; holder?: number }[],
  number: number,
  holder: number,
) => entries.some((entry) => entry.number === number && entry.holder === holder);

const WITHOUT_LENGTH = (value: SyntaxValue): SyntaxValue =>
  value.kind === 'dict'
    ? { kind: 'dict', entries: new Map([...value.entries].filter(([key]) => key !== 'Length')) }
    : value;

/** Whether two objects say the same: a stream by its dictionary and its bytes as they are packed. */
function sameObject(a: PdfObject, b: PdfObject): boolean {
  if (a instanceof PdfStream || b instanceof PdfStream)
    return (
      a instanceof PdfStream &&
      b instanceof PdfStream &&
      sameValue(WITHOUT_LENGTH(syntaxOf(a)), WITHOUT_LENGTH(syntaxOf(b))) &&
      sameBytes(a.data, b.data)
    );
  return sameValue(syntaxOf(a), syntaxOf(b));
}

/** Whether the writer reads an object as LiveDoc's own reader does. */
const agrees = (object: PdfObject | null, { value, stream }: Exclude<Written, 'freed'>): boolean =>
  object === null
    ? value.kind === 'null'
    : sameValue(syntaxOf(object), value) &&
      (stream === null
        ? !(object instanceof PdfStream)
        : object instanceof PdfStream && sameBytes(object.data, stream));

/**
 * What the saves after the first `signedBytes` of `file` changed, added and freed; or why that can't be read, by
 * name. A protected file's strings and streams are compared as the writer reads them out of its protection.
 */
export async function laterRevisions(
  file: Uint8Array,
  signedBytes: number,
  password: string | null,
): Promise<LaterRevisions | { readonly unread: string }> {
  try {
    const before = await opened(file.slice(0, signedBytes), password);
    const now = await opened(file.slice(), password);
    const trailer = syntaxOf(before.context.info.trailer) as SyntaxDict;
    const { written, bearing } = await writtenAfter(file, signedBytes, trailer);
    const moved = new Set<number>();
    for (const [number, left] of written) {
      const old = before.getObject(PdfRef.of(number, 0));
      if (left === 'freed') {
        if (old) moved.add(number);
        continue;
      }
      const object = now.getObject(PdfRef.of(number, 0));
      if (!now.isEncrypted && !agrees(object, left)) throw new Unreadable('disagreed');
      if (!object || !old || !sameObject(old, object)) moved.add(number);
    }
    return { before, now, moved, bearing };
  } catch (error) {
    if (error instanceof Unreadable) return { unread: error.message };
    if (error instanceof Refused) return { unread: error.refusal };
    throw error;
  }
}
