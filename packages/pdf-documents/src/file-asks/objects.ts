// Every object a file holds, found by its own header (`12 0 obj`) wherever that stands, and in its object streams
// (ISO 32000-1, 7.5.7). A cross-reference is never asked: it may name any of them, so a number written twice has both,
// and whoever counts takes the one that asks for more.
import type { AskBudget } from './budget';
import { unpack } from './unpack';
import {
  isDict,
  KIND,
  latin,
  nameOf,
  Ref,
  REGULAR,
  ValueReader,
  type Dict,
  type Value,
} from './values';

const O = 0x6f;
const B = 0x62;
const J = 0x6a;
const LF = 10;
const CR = 13;
const isWhite = (byte: number | undefined): boolean =>
  byte === 32 || byte === 10 || byte === 13 || byte === 9 || byte === 0 || byte === 12;

/** One writing of an object: its value, and its stream's packed bytes where it has one. */
export type Written = { readonly value: Value; readonly packed: Uint8Array | null };

/** Where one writing starts: in the file, or in the object stream `within` (an index), by its offset there. */
type Place = { readonly at: number; readonly within: number };

/** What of the unpacked object streams is kept at once: one asked for again is unpacked again. */
const KEPT_BYTES = 16 * 1024 * 1024;
/** Values kept once read, before they are let go of together. */
const KEPT_VALUES = 20_000;

const COMMENT_MAX = 256;
const WORD_MAX = 256;

/** Where the comment `at` lies in starts, or -1 where it lies in none. */
function commentStart(bytes: Uint8Array, at: number): number {
  for (let back = at; back >= 0 && at - back < COMMENT_MAX; back -= 1) {
    const byte = bytes[back];
    if (byte === LF || byte === CR) return -1;
    if (byte === 0x25) return back;
  }
  return -1;
}

/** The last byte before the space that ends at `at`; comments are space too where `comments` says so. */
function beforeSpace(bytes: Uint8Array, at: number, comments: boolean): number {
  let last = at;
  for (;;) {
    while (last >= 0 && isWhite(bytes[last])) last -= 1;
    const comment = comments ? commentStart(bytes, last) : -1;
    if (comment < 0) return last;
    last = comment - 1;
  }
}

/** The number the word that ends at `end` is to the engine, which reads as far as it understands; -1 for none. */
function numberEndingAt(
  bytes: Uint8Array,
  end: number,
): { readonly number: number; readonly start: number } {
  let start = end;
  while (start > 0 && end - start < WORD_MAX && KIND[bytes[start - 1]!] === REGULAR) start -= 1;
  const number = Number.parseInt(latin(bytes, start, end + 1), 10);
  return { number: number >= 0 ? number : -1, start };
}

/** The object number of the header whose `obj` stands at `at`, or -1 where it heads nothing. */
function numberBefore(bytes: Uint8Array, at: number, comments: boolean): number {
  const end = beforeSpace(bytes, at - 1, comments);
  if (end < 0) return -1;
  const generation = numberEndingAt(bytes, end);
  if (generation.number < 0) return -1;
  const before = beforeSpace(bytes, generation.start - 1, comments);
  return before < 0 || before === generation.start - 1 ? -1 : numberEndingAt(bytes, before).number;
}

export class FileObjects {
  readonly bytes: Uint8Array;
  private readonly budget: AskBudget;
  private readonly places = new Map<number, Place | Place[]>();
  private readonly holders: { readonly object: Written; bytes: Uint8Array | null }[] = [];
  private keptBytes = 0;
  private readonly kept = new Map<number, readonly Written[]>();
  private found = 0;

  constructor(bytes: Uint8Array, budget: AskBudget) {
    this.bytes = bytes;
    this.budget = budget;
    for (let at = bytes.indexOf(O); at >= 0; at = bytes.indexOf(O, at + 1)) {
      if (bytes[at + 1] !== B || bytes[at + 2] !== J) continue;
      if (!isWhite(bytes[at - 1])) continue;
      const number = numberBefore(bytes, at, false);
      if (number >= 0) this.place(number, { at: at + 3, within: -1 });
      // A comment may stand between the words of a header, or a header in what looks like a comment: both are read.
      const past = numberBefore(bytes, at, true);
      if (past >= 0 && past !== number) this.place(past, { at: at + 3, within: -1 });
    }
  }

  /** Whether an object is written more than once: which of them holds is the reader's to say. */
  get rewritten(): boolean {
    return this.found > this.places.size;
  }

  get count(): number {
    return this.found;
  }

  /** The number of every object, each once. */
  numbers(): IterableIterator<number> {
    return this.places.keys();
  }

  private place(number: number, place: Place): void {
    this.found += 1;
    this.budget.hold('objects', this.found);
    const held = this.places.get(number);
    if (held === undefined) this.places.set(number, place);
    else if (Array.isArray(held)) held.push(place);
    else this.places.set(number, [held, place]);
  }

  /** Reads what the object stream `object` holds, where it is one. */
  hold(object: Written): void {
    const { value, packed } = object;
    if (!packed || !isDict(value) || nameOf(this.one(value.get('Type'))) !== 'ObjStm') return;
    const count = this.one(value.get('N'));
    const first = this.one(value.get('First'));
    if (typeof count !== 'number' || typeof first !== 'number') return;
    const within = this.holders.push({ object, bytes: null }) - 1;
    const bytes = this.held(within);
    const reader = new ValueReader(bytes, 0, Math.min(bytes.length, Math.max(0, first)));
    for (let index = 0; index < count && reader.at < reader.end; index += 1) {
      const number = reader.value();
      const offset = reader.value();
      if (typeof number !== 'number' || typeof offset !== 'number') continue;
      this.place(number, { at: first + offset, within });
      this.kept.delete(number);
    }
  }

  private held(within: number): Uint8Array {
    const holder = this.holders[within]!;
    if (holder.bytes) return holder.bytes;
    const { value, packed } = holder.object;
    const bytes = unpack(packed!, value as Dict, this.one, this.budget).slice();
    this.keptBytes += bytes.length;
    if (this.keptBytes > KEPT_BYTES) {
      for (const other of this.holders) other.bytes = null;
      this.keptBytes = bytes.length;
    }
    holder.bytes = bytes;
    return bytes;
  }

  /** Every writing of the object `number`. */
  writings(number: number): readonly Written[] {
    const kept = this.kept.get(number);
    if (kept) return kept;
    const held = this.places.get(number);
    const places = held === undefined ? [] : Array.isArray(held) ? held : [held];
    const read = places.map((place) => this.read(place));
    if (this.kept.size >= KEPT_VALUES) this.kept.clear();
    this.kept.set(number, read);
    return read;
  }

  private read({ at, within }: Place): Written {
    const bytes = within < 0 ? this.bytes : this.held(within);
    const reader = new ValueReader(bytes, at);
    const value = reader.value();
    this.budget.step(reader.at - at);
    if (within >= 0 || !isDict(value)) return { value, packed: null };
    reader.skipSpace();
    return { value, packed: reader.word() === 'stream' ? this.packed(value, reader.at) : null };
  }

  /** A stream's bytes: as far as its `Length` says or its `endstream` stands, whichever is further. */
  private packed(dict: Dict, after: number): Uint8Array {
    const { bytes } = this;
    // The data starts on the next line, whatever stands behind the word.
    let from = after;
    while (from < bytes.length && bytes[from] !== CR && bytes[from] !== LF) from += 1;
    if (bytes[from] === CR) from += 1;
    if (bytes[from] === LF) from += 1;
    const length = dict.get('Length');
    // A length written elsewhere is that object's, and is read as a number alone.
    const said = length instanceof Ref ? this.numberAt(length.object) : length;
    const least = Math.min(typeof said === 'number' && said > 0 ? from + said : from, bytes.length);
    const end = endOfStream(bytes, least);
    this.budget.step(end - least);
    return bytes.subarray(from, end);
  }

  private numberAt(number: number): number {
    const held = this.places.get(number);
    const places = held === undefined ? [] : Array.isArray(held) ? held : [held];
    let most = 0;
    for (const { at, within } of places) {
      if (within >= 0) continue;
      const value = new ValueReader(this.bytes, at, Math.min(at + 64, this.bytes.length)).value();
      if (typeof value === 'number') most = Math.max(most, value);
    }
    return most;
  }

  /** What `value` stands for where one answer is enough: a reference's last writing. */
  readonly one = (value: Value | undefined): Value | undefined => {
    let at = value;
    for (let hops = 0; at instanceof Ref && hops < 32; hops += 1)
      at = this.writings(at.object).at(-1)?.value;
    return at instanceof Ref ? undefined : at;
  };

  /** Every value `value` may stand for: each writing of what it refers to. */
  every(value: Value | undefined): readonly Value[] {
    if (value === undefined) return [];
    if (!(value instanceof Ref)) return [value];
    return this.writings(value.object).flatMap(({ value: written }) =>
      written instanceof Ref ? [this.one(written) ?? null] : [written],
    );
  }

  unpacked({ value, packed }: Written): Uint8Array {
    return packed && isDict(value)
      ? unpack(packed, value, this.one, this.budget)
      : new Uint8Array(0);
  }
}

const ENDSTREAM = [...'endstream'].map((letter) => letter.charCodeAt(0));

function endOfStream(bytes: Uint8Array, from: number): number {
  for (
    let at = bytes.indexOf(ENDSTREAM[0]!, from);
    at >= 0;
    at = bytes.indexOf(ENDSTREAM[0]!, at + 1)
  )
    if (ENDSTREAM.every((letter, index) => bytes[at + index] === letter)) return at;
  return bytes.length;
}
