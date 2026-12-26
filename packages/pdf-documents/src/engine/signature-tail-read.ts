// One revision of what follows the bake in a Participant's signed file, read as a reader of the whole file sees it
// (docs/specs/035-pdf-documents/signing.md "The signed file is checked by the room"): its objects, the one
// cross-reference section that lists them, as a table or a stream, its trailer, and where it ends, so the revision
// after it (a signature's verification information) is read in turn. Read strictly: anything a reader might take
// another way (a second section, an entry into the bake, an object no entry lists, a compressed object, bytes after
// the end mark that are no revision) is refused by name, and every size is bounded. Pure but for inflating a
// cross-reference stream.
import { PDF_SIGNATURE_ADDITION_MAX_OBJECTS } from '../limits';
import { Refused, Scanner, type SyntaxDict, type SyntaxValue } from './pdf-syntax-read';

/** One object the tail defines, where it begins in the whole file. */
export type TailObject = {
  readonly number: number;
  readonly generation: number;
  readonly offset: number;
  readonly value: SyntaxValue;
  /** A stream's body as it is in the file; null for any other object. */
  readonly stream: Uint8Array | null;
};

/** One entry of the tail's cross-reference section. */
export type TailEntry =
  | {
      readonly kind: 'used';
      readonly number: number;
      readonly generation: number;
      readonly offset: number;
    }
  | { readonly kind: 'free'; readonly number: number }
  /** Packed in the object stream `holder`, the `index`th in it. */
  | {
      readonly kind: 'compressed';
      readonly number: number;
      readonly holder: number;
      readonly index: number;
    };

/** Why the tail cannot be read as one signature's addition. */
export type TailUnread =
  | 'syntax'
  | 'depth'
  | 'string'
  | 'objects'
  | 'duplicate-object'
  | 'xref'
  | 'xref-stream'
  | 'no-xref'
  | 'startxref'
  | 'after-end';

export type TailRead =
  | {
      readonly ok: true;
      readonly objects: ReadonlyMap<number, TailObject>;
      readonly entries: readonly TailEntry[];
      readonly trailer: SyntaxDict;
      /** Where the cross-reference section begins in the whole file, and where `startxref` says it does. */
      readonly xrefAt: number;
      readonly startxref: number;
      /** The number of the stream that lists the objects; null where a table does. */
      readonly listing: number | null;
      /** Whether a table and a stream list the same objects, for older readers and newer ones. */
      readonly hybrid: boolean;
      /** Where the revision after it begins in the tail read; the tail's length where it is the last. */
      readonly end: number;
    }
  | { readonly ok: false; readonly found: TailUnread };

/** A tail's values nest no deeper, and no string in it runs longer, than a signature's do. */
export const TAIL_BOUNDS = { depth: 32, stringBytes: 1_048_576, keysOnce: true };
/** The end-of-file mark, and the end of line that closes it. */
const EOF_MARK = /^[\0\t\n\f\r ]*%%EOF(?:\r\n|\r|\n)?/;
/** White space alone: what may follow the last revision. */
const WHITE_ONLY = /^[\0\t\n\f\r ]*$/;
/** The end-of-file mark with the white space a writer leaves round it. */
const EOF_MOST = 64;

export class Unread extends Error {
  readonly found: TailUnread;
  constructor(found: TailUnread) {
    super(found);
    this.found = found;
  }
}

const entriesOf = (dict: SyntaxDict) => dict.entries;
const numberOf = (value: SyntaxValue | undefined): number | null =>
  value?.kind === 'number' && Number.isSafeInteger(value.value) && value.value >= 0
    ? value.value
    : null;

/** A cross-reference table's subsections, from just after `xref` to just after `trailer`. */
function readTable(scanner: Scanner): TailEntry[] {
  const entries: TailEntry[] = [];
  for (;;) {
    if (scanner.takes('trailer')) return entries;
    const first = scanner.integer();
    const count = scanner.integer();
    if (first === null || count === null) throw new Unread('xref');
    if (entries.length + count > PDF_SIGNATURE_ADDITION_MAX_OBJECTS + 1)
      throw new Unread('objects');
    for (let n = 0; n < count; n += 1) {
      const offset = scanner.integer();
      const generation = scanner.integer();
      scanner.skipWhite();
      const kind = scanner.word();
      if (offset === null || generation === null) throw new Unread('xref');
      if (kind === 'n') entries.push({ kind: 'used', number: first + n, generation, offset });
      else if (kind === 'f') entries.push({ kind: 'free', number: first + n });
      else throw new Unread('xref');
    }
  }
}

/** Whether a stream is packed with Flate alone, with nothing, or in a way not read here. */
export function flateFilterOf(dict: SyntaxDict): 'flate' | 'none' | 'other' {
  const filter = dict.entries.get('Filter');
  if (filter === undefined) return 'none';
  const only = filter.kind === 'array' && filter.items.length === 1 ? filter.items[0] : filter;
  return only?.kind === 'name' && only.value === 'FlateDecode' ? 'flate' : 'other';
}

/** A stream's body inflated, never past `most` bytes. */
export async function inflated(body: Uint8Array, most: number): Promise<Uint8Array> {
  const reader = new Response(body as Uint8Array<ArrayBuffer>)
    .body!.pipeThrough(new DecompressionStream('deflate'))
    .getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > most) throw new Unread('xref-stream');
      chunks.push(value);
    }
  } catch (error) {
    if (error instanceof Unread) throw error;
    throw new Unread('xref-stream');
  } finally {
    await reader.cancel().catch(() => undefined);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.byteLength;
  }
  return out;
}

/** Rows undone from the PNG predictors (ISO 32000-2, 7.4.4.4), each row led by its filter's byte. */
function unpredicted(data: Uint8Array, columns: number): Uint8Array {
  const row = columns + 1;
  if (data.length % row !== 0) throw new Unread('xref-stream');
  const out = new Uint8Array((data.length / row) * columns);
  for (let r = 0; r < data.length / row; r += 1) {
    const filter = data[r * row]!;
    for (let c = 0; c < columns; c += 1) {
      const raw = data[r * row + 1 + c]!;
      const left = c > 0 ? out[r * columns + c - 1]! : 0;
      const up = r > 0 ? out[(r - 1) * columns + c]! : 0;
      const upLeft = r > 0 && c > 0 ? out[(r - 1) * columns + c - 1]! : 0;
      let value: number;
      if (filter === 0) value = raw;
      else if (filter === 1) value = raw + left;
      else if (filter === 2) value = raw + up;
      else if (filter === 3) value = raw + Math.floor((left + up) / 2);
      else if (filter === 4) {
        const p = left + up - upLeft;
        const [pa, pb, pc] = [Math.abs(p - left), Math.abs(p - up), Math.abs(p - upLeft)];
        value = raw + (pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft);
      } else throw new Unread('xref-stream');
      out[r * columns + c] = value & 0xff;
    }
  }
  return out;
}

/** A cross-reference stream's entries (ISO 32000-2, 7.5.8). */
async function readXrefStream(object: TailObject): Promise<TailEntry[]> {
  if (!object.stream) throw new Unread('xref-stream');
  const dict = object.value as SyntaxDict;
  const get = (key: string) => entriesOf(dict).get(key);
  const widths = get('W');
  if (widths?.kind !== 'array' || widths.items.length !== 3) throw new Unread('xref-stream');
  const w = widths.items.map(numberOf);
  if (w.some((each) => each === null || each > 8)) throw new Unread('xref-stream');
  const [w0, w1, w2] = w as [number, number, number];
  const columns = w0 + w1 + w2;
  const size = numberOf(get('Size'));
  const index = get('Index');
  const ranges: number[] =
    index === undefined
      ? [0, size ?? -1]
      : index.kind === 'array'
        ? index.items.map((item) => numberOf(item) ?? -1)
        : [-1];
  if (ranges.length % 2 !== 0 || ranges.some((each) => each < 0) || columns === 0)
    throw new Unread('xref-stream');
  const count = ranges.reduce((sum, each, at) => (at % 2 === 1 ? sum + each : sum), 0);
  if (count > PDF_SIGNATURE_ADDITION_MAX_OBJECTS + 1) throw new Unread('objects');
  const filter = flateFilterOf(dict);
  if (filter === 'other') throw new Unread('xref-stream');
  let data =
    filter === 'flate' ? await inflated(object.stream, count * (columns + 1)) : object.stream;
  const parms = get('DecodeParms');
  const predictor = parms?.kind === 'dict' ? (numberOf(parms.entries.get('Predictor')) ?? 1) : 1;
  if (predictor >= 10) {
    const declared = parms?.kind === 'dict' ? numberOf(parms.entries.get('Columns')) : null;
    if (declared !== columns) throw new Unread('xref-stream');
    data = unpredicted(data, columns);
  } else if (predictor !== 1 || (parms !== undefined && parms.kind !== 'dict'))
    throw new Unread('xref-stream');
  if (data.length !== count * columns) throw new Unread('xref-stream');
  const field = (row: number, from: number, width: number) => {
    let value = 0;
    for (let n = 0; n < width; n += 1) value = value * 256 + data[row * columns + from + n]!;
    return value;
  };
  const entries: TailEntry[] = [];
  let row = 0;
  for (let at = 0; at < ranges.length; at += 2)
    for (let n = 0; n < ranges[at + 1]!; n += 1, row += 1) {
      const number = ranges[at]! + n;
      const type = w0 === 0 ? 1 : field(row, 0, w0);
      if (type === 0) entries.push({ kind: 'free', number });
      else if (type === 1)
        entries.push({
          kind: 'used',
          number,
          offset: field(row, w0, w1),
          generation: w2 === 0 ? 0 : field(row, w0 + w1, w2),
        });
      else
        entries.push({
          kind: 'compressed',
          number,
          holder: field(row, w0, w1),
          index: field(row, w0 + w1, w2),
        });
    }
  return entries;
}

/** Whether a table and a stream list the same objects in the same places, the stream `own` and freed ones aside. */
function listsAlike(table: readonly TailEntry[], stream: readonly TailEntry[], own: number) {
  const places = (entries: readonly TailEntry[]) =>
    entries
      .filter(({ kind, number }) => kind !== 'free' && number !== own)
      .map((entry) => JSON.stringify([entry.number, entry.kind === 'used' ? entry.offset : null]))
      .sort()
      .join();
  return places(table) === places(stream);
}

/** Reads `tail`, which begins at `base` in the whole file. */
export async function readSignatureTail(tail: Uint8Array, base: number): Promise<TailRead> {
  const scanner = new Scanner(tail, TAIL_BOUNDS);
  const objects = new Map<number, TailObject>();
  let table: { entries: TailEntry[]; trailer: SyntaxDict; at: number } | null = null;
  let startxref: number | null = null;
  let end = tail.length;
  const lengths: { of: number; number: number; body: Uint8Array }[] = [];
  try {
    for (;;) {
      scanner.skipWhite();
      if (scanner.done) break;
      if (startxref !== null) throw new Unread('after-end');
      const start = scanner.at;
      const number = scanner.integer();
      if (number !== null) {
        const generation = scanner.integer();
        if (generation === null || !scanner.takes('obj')) throw new Unread('syntax');
        if (objects.size >= PDF_SIGNATURE_ADDITION_MAX_OBJECTS) throw new Unread('objects');
        const value = scanner.value(0);
        let stream: Uint8Array | null = null;
        if (scanner.takes('stream')) {
          const said = value.kind === 'dict' ? value.entries.get('Length') : undefined;
          const length = said?.kind === 'ref' ? scanner.lengthToEnd() : numberOf(said);
          if (length === null) throw new Unread('syntax');
          stream = scanner.streamBody(length);
          // One said by an object of its own is read to its end mark, and must come to what that object says.
          if (said?.kind === 'ref') lengths.push({ of: said.object, number, body: stream });
        }
        if (!scanner.takes('endobj')) throw new Unread('syntax');
        if (objects.has(number)) throw new Unread('duplicate-object');
        objects.set(number, { number, generation, offset: base + start, value, stream });
        continue;
      }
      const word = scanner.word();
      if (word === 'xref') {
        if (table) throw new Unread('xref');
        const entries = readTable(scanner);
        const trailer = scanner.value(0);
        if (trailer.kind !== 'dict') throw new Unread('syntax');
        table = { entries, trailer, at: base + start };
      } else if (word === 'startxref') {
        startxref = scanner.integer();
        if (startxref === null) throw new Unread('startxref');
        // The end-of-file mark follows; the scanner would step past any comment as white space. After it, white
        // space alone ends the tail; anything else is read as the next revision.
        const mark = EOF_MARK.exec(
          String.fromCharCode(...tail.subarray(scanner.at, scanner.at + EOF_MOST)),
        );
        if (!mark) throw new Unread('after-end');
        const after = tail.subarray(scanner.at + mark[0].length);
        if (after.length > EOF_MOST || !WHITE_ONLY.test(String.fromCharCode(...after)))
          end = scanner.at + mark[0].length;
        break;
      } else throw new Unread('syntax');
    }
    if (startxref === null) throw new Unread('startxref');
    for (const { of, number, body } of lengths) {
      const length = numberOf(objects.get(of)?.value);
      // Without its length the body holds the end of line before its end mark too.
      const spare =
        length === null ? '' : String.fromCharCode(...body.subarray(length).slice(0, 3));
      if (length === null || length > body.length || !['', '\n', '\r', '\r\n'].includes(spare))
        throw new Unread('syntax');
      objects.set(number, { ...objects.get(number)!, stream: body.subarray(0, length) });
    }
    const streams = [...objects.values()].filter(
      ({ value }) =>
        value.kind === 'dict' &&
        value.entries.get('Type')?.kind === 'name' &&
        (value.entries.get('Type') as { value: string }).value === 'XRef',
    );
    if (table) {
      const { entries, trailer, at } = table;
      const read = { ok: true, objects, entries, trailer, xrefAt: at, startxref, end } as const;
      // A stream the trailer doesn't name lists nothing: no reader looks at it, and it is an object like any other.
      const named = trailer.entries.get('XRefStm');
      if (named === undefined) return { ...read, listing: null, hybrid: false };
      const both = streams.find(({ offset }) => offset === numberOf(named));
      if (!both || !listsAlike(entries, await readXrefStream(both), both.number))
        throw new Unread('xref');
      return { ...read, listing: both.number, hybrid: true };
    }
    if (streams.length !== 1) throw new Unread('no-xref');
    const [xref] = streams;
    if (!xref?.stream) throw new Unread('xref-stream');
    return {
      ok: true,
      objects,
      entries: await readXrefStream(xref),
      trailer: xref.value as SyntaxDict,
      xrefAt: xref.offset,
      startxref,
      end,
      listing: xref.number,
      hybrid: false,
    };
  } catch (error) {
    if (error instanceof Unread) return { ok: false, found: error.found };
    if (error instanceof Refused) return { ok: false, found: error.refusal };
    throw error;
  }
}
