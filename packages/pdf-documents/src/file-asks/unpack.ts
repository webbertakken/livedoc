// A stream's bytes unpacked as the engine unpacks them (ISO 32000-1, 7.4), for counting what they hold: what comes out
// before a fault counts, since the engine reads that far too, and nothing comes out past the budget.
import { Inflate } from 'pako';
import type { AskBudget } from './budget';
import { hexDigit, isDict, isList, nameOf, type Dict, type Value } from './values';

type Resolve = (value: Value | undefined) => Value | undefined;
type Unpacker = (packed: Uint8Array, parms: Dict | null, budget: AskBudget) => Uint8Array;

const PACKED_AT_ONCE = 65_536;

/** Bytes gathered as they come, each run counted before it is kept. */
class Gathered {
  private bytes = new Uint8Array(4096);
  length = 0;
  private readonly budget: AskBudget;
  constructor(budget: AskBudget) {
    this.budget = budget;
  }
  private room(more: number): void {
    this.budget.unpack(more);
    if (this.length + more <= this.bytes.length) return;
    const grown = new Uint8Array(Math.max(this.bytes.length * 2, this.length + more));
    grown.set(this.bytes.subarray(0, this.length));
    this.bytes = grown;
  }
  add(run: Uint8Array): void {
    this.room(run.length);
    this.bytes.set(run, this.length);
    this.length += run.length;
  }
  push(byte: number): void {
    this.room(1);
    this.bytes[this.length++] = byte;
  }
  repeat(byte: number, times: number): void {
    this.room(times);
    this.bytes.fill(byte, this.length, this.length + times);
    this.length += times;
  }
  /** The run at `from` once more, which may reach into itself. */
  again(from: number, times: number): void {
    this.room(times);
    for (let at = 0; at < times; at += 1) this.bytes[this.length++] = this.bytes[from + at]!;
  }
  whole(): Uint8Array {
    return this.bytes.subarray(0, this.length);
  }
}

// `strm` is private in pako's types: it alone holds what was inflated and not yet handed over.
type Inflating = {
  readonly strm: { readonly output: Uint8Array | null; readonly next_out: number };
  ended: boolean;
  err: number;
  onData: (run: Uint8Array) => void;
  push: (run: Uint8Array, last: boolean) => boolean;
};

function inflated(packed: Uint8Array, parms: Dict | null, budget: AskBudget): Uint8Array {
  const out = new Gathered(budget);
  const inflate = new Inflate({ chunkSize: PACKED_AT_ONCE }) as unknown as Inflating;
  inflate.onData = (run) => out.add(run);
  for (let at = 0; at < packed.length && !inflate.ended; at += PACKED_AT_ONCE)
    inflate.push(packed.subarray(at, at + PACKED_AT_ONCE), false);
  // What it held when the stream broke or stopped short: a whole one handed everything over as it ended.
  const { output, next_out: held } = inflate.strm;
  if (output && held > 0 && (inflate.err !== 0 || !inflate.ended))
    out.add(output.subarray(0, held));
  return predicted(out.whole(), parms);
}

/** Past the last code of twelve bits, after which a table is full. */
const LZW_CODES = 4096;

function lzw(packed: Uint8Array, parms: Dict | null, budget: AskBudget): Uint8Array {
  const out = new Gathered(budget);
  const early = parms?.get('EarlyChange') === 0 ? 0 : 1;
  // An entry is a run already written and the byte behind it, so it is kept as where that lies.
  const from = new Int32Array(LZW_CODES);
  const long = new Int32Array(LZW_CODES);
  let next = 258;
  let width = 9;
  let bits = 0;
  let held = 0;
  let before: { readonly start: number; readonly length: number } | null = null;
  for (const byte of packed) {
    bits = ((bits << 8) | byte) & 0xff_ffff;
    held += 8;
    if (held < width) continue;
    held -= width;
    const code = (bits >> held) & ((1 << width) - 1);
    if (code === 257) break;
    if (code === 256) {
      next = 258;
      width = 9;
      before = null;
      continue;
    }
    const adds = before !== null && next < LZW_CODES;
    if (before && adds) {
      from[next] = before.start;
      long[next] = before.length + 1;
    }
    const start = out.length;
    if (code < 256) out.push(code);
    else if (before && code < (adds ? next + 1 : next)) out.again(from[code]!, long[code]!);
    else break;
    if (adds) next += 1;
    before = { start, length: out.length - start };
    if (next + early >= 1 << width && width < 12) width += 1;
  }
  return predicted(out.whole(), parms);
}

function asciiHex(packed: Uint8Array, _: Dict | null, budget: AskBudget): Uint8Array {
  const out = new Gathered(budget);
  let high = -1;
  for (const byte of packed) {
    if (byte === 0x3e) break;
    const digit = hexDigit(byte);
    if (digit < 0) continue;
    if (high < 0) high = digit;
    else {
      out.push(high * 16 + digit);
      high = -1;
    }
  }
  if (high >= 0) out.push(high * 16);
  return out.whole();
}

function ascii85(packed: Uint8Array, _: Dict | null, budget: AskBudget): Uint8Array {
  const out = new Gathered(budget);
  let group = 0;
  let count = 0;
  const put = (bytes: number) => {
    for (let at = 0; at < bytes; at += 1) out.push(Math.floor(group / 256 ** (3 - at)) & 0xff);
    group = 0;
    count = 0;
  };
  for (const byte of packed) {
    if (byte === 0x7e) break;
    if (byte === 0x7a && count === 0) put(4);
    else if (byte >= 0x21 && byte <= 0x75) {
      group = group * 85 + byte - 0x21;
      count += 1;
      if (count === 5) put(4);
    }
  }
  if (count > 1) {
    const bytes = count - 1;
    for (; count < 5; count += 1) group = group * 85 + 84;
    put(bytes);
  }
  return out.whole();
}

function runLength(packed: Uint8Array, _: Dict | null, budget: AskBudget): Uint8Array {
  const out = new Gathered(budget);
  for (let at = 0; at < packed.length;) {
    const length = packed[at++]!;
    if (length === 128) break;
    if (length < 128) {
      out.add(packed.subarray(at, at + length + 1));
      at += length + 1;
    } else out.repeat(packed[at++] ?? 0, 257 - length);
  }
  return out.whole();
}

const UNPACKERS: Readonly<Record<string, Unpacker>> = {
  FlateDecode: inflated,
  Fl: inflated,
  LZWDecode: lzw,
  LZW: lzw,
  ASCIIHexDecode: asciiHex,
  AHx: asciiHex,
  ASCII85Decode: ascii85,
  A85: ascii85,
  RunLengthDecode: runLength,
  RL: runLength,
};

const count = (value: Value | undefined, none: number): number =>
  typeof value === 'number' && value >= 1 && value <= 1_000_000 ? Math.floor(value) : none;

/** The bytes as they were before a predictor (7.4.4.4): PNG's, a filter each row, or TIFF's on whole bytes. */
function predicted(bytes: Uint8Array, parms: Dict | null): Uint8Array {
  const predictor = parms?.get('Predictor');
  if (typeof predictor !== 'number' || predictor < 2) return bytes;
  const colours = count(parms?.get('Colors'), 1);
  const bits = count(parms?.get('BitsPerComponent'), 8);
  const pixel = Math.max(1, Math.ceil((colours * bits) / 8));
  const row = Math.ceil((colours * bits * count(parms?.get('Columns'), 1)) / 8);
  if (predictor < 10) {
    for (let start = 0; start < bytes.length; start += row)
      for (let at = start + pixel; at < Math.min(start + row, bytes.length); at += 1)
        bytes[at] = bytes[at]! + bytes[at - pixel]!;
    return bytes;
  }
  const rows = Math.ceil(bytes.length / (row + 1));
  let to = 0;
  for (let line = 0; line < rows; line += 1) {
    const from = line * (row + 1);
    const filter = bytes[from]!;
    const here = to;
    for (let at = 0; at < row && from + 1 + at < bytes.length; at += 1, to += 1) {
      const left = at >= pixel ? bytes[to - pixel]! : 0;
      const up = line > 0 ? bytes[here - row + at]! : 0;
      const corner = line > 0 && at >= pixel ? bytes[here - row + at - pixel]! : 0;
      bytes[to] = bytes[from + 1 + at]! + guess(filter, left, up, corner);
    }
  }
  return bytes.subarray(0, to);
}

function guess(filter: number, left: number, up: number, corner: number): number {
  if (filter === 1) return left;
  if (filter === 2) return up;
  if (filter === 3) return (left + up) >> 1;
  if (filter !== 4) return 0;
  const straight = left + up - corner;
  const [a, b, c] = [left, up, corner].map((near) => Math.abs(straight - near)) as [
    number,
    number,
    number,
  ];
  return a <= b && a <= c ? left : b <= c ? up : corner;
}

/** The names of a stream's filters, in the order they are undone, each with its parameters. */
export function filtersOf(
  dict: Dict,
  resolve: Resolve,
): readonly { readonly filter: string; readonly parms: Dict | null }[] {
  const listed = resolve(dict.get('Filter'));
  const given = resolve(dict.get('DecodeParms'));
  const filters = isList(listed) ? listed : listed === undefined ? [] : [listed];
  return filters.flatMap((one, at): { readonly filter: string; readonly parms: Dict | null }[] => {
    const filter = nameOf(resolve(one));
    if (filter === null) return [];
    const parms = resolve(isList(given) ? given[at] : given);
    if (!isDict(parms)) return [{ filter, parms: null }];
    return [
      { filter, parms: new Map([...parms].map(([key, value]) => [key, resolve(value) ?? null])) },
    ];
  });
}

/** `packed` with its filters undone; a filter that is a picture's own leaves the bytes as they are, as in the engine. */
export function unpack(
  packed: Uint8Array,
  dict: Dict,
  resolve: Resolve,
  budget: AskBudget,
): Uint8Array {
  let bytes = packed;
  for (const { filter, parms } of filtersOf(dict, resolve)) {
    if (filter === 'Crypt') continue;
    const undo = Object.hasOwn(UNPACKERS, filter) ? UNPACKERS[filter] : undefined;
    if (!undo) return bytes;
    bytes = undo(bytes, parms, budget);
  }
  return bytes;
}
