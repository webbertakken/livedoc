// The values a PDF writes, read for what a file asks for (docs/specs/035-pdf-documents/performance.md "What a file asks
// for"). Unlike `pdf-syntax-read.ts`, which refuses what it cannot read, this steps over it as the engine does: a file
// is counted however it is damaged. Nothing here recurses with the file: a value deeper than
// `DEPTH_MAX` is null, as it is to the engine.

export class Name {
  readonly name: string;
  constructor(name: string) {
    this.name = name;
  }
}
export class Ref {
  readonly object: number;
  constructor(object: number) {
    this.object = object;
  }
}
/** A string as it lies in the file, its delimiters left off; read only where it is asked for. */
export class RawString {
  readonly bytes: Uint8Array;
  readonly hex: boolean;
  constructor(bytes: Uint8Array, hex: boolean) {
    this.bytes = bytes;
    this.hex = hex;
  }
}
export type Dict = ReadonlyMap<string, Value>;
export type Value = number | boolean | null | Name | Ref | RawString | readonly Value[] | Dict;

export const isDict = (value: Value | undefined): value is Dict => value instanceof Map;
export const isList = (value: Value | undefined): value is readonly Value[] => Array.isArray(value);
export const nameOf = (value: Value | undefined): string | null =>
  value instanceof Name ? value.name : null;

/** As the engine's own parser has it. */
const DEPTH_MAX = 64;
const NAME_MAX = 256;

export const REGULAR = 0;
export const WHITE = 1;
export const DELIMITER = 2;
/** What each byte is to a PDF (ISO 32000-1, 7.2.2). */
export const KIND = new Uint8Array(256);
for (const white of [0, 9, 10, 12, 13, 32]) KIND[white] = WHITE;
for (const delimiter of '()<>[]{}/%') KIND[delimiter.charCodeAt(0)] = DELIMITER;

const LF = 10;
const CR = 13;
const PERCENT = 0x25;
const OPEN = 0x28;
const CLOSE = 0x29;
const LESS = 0x3c;
const MORE = 0x3e;
const OPEN_LIST = 0x5b;
const CLOSE_LIST = 0x5d;
const SLASH = 0x2f;
const HASH = 0x23;
const BACKSLASH = 0x5c;

/** Where the value of a hex digit is, or -1. */
export const hexDigit = (byte: number): number => {
  if (byte >= 0x30 && byte <= 0x39) return byte - 0x30;
  const lower = byte | 0x20;
  return lower >= 0x61 && lower <= 0x66 ? lower - 0x57 : -1;
};

/** What ends a list or a dictionary, and a word that is no value (`endobj`, an operator). */
class Word {
  readonly word: string;
  constructor(word: string) {
    this.word = word;
  }
}

const END_LIST = new Word(']');
const END_DICT = new Word('>>');
const NOTHING_LEFT = new Word('');

/** The bytes from `at`, read value by value. */
export class ValueReader {
  at: number;
  readonly bytes: Uint8Array;
  readonly end: number;

  constructor(bytes: Uint8Array, at = 0, end = bytes.length) {
    this.bytes = bytes;
    this.at = at;
    this.end = end;
  }

  skipSpace(): void {
    const { bytes, end } = this;
    while (this.at < end) {
      const byte = bytes[this.at]!;
      if (byte === PERCENT) {
        while (this.at < end && bytes[this.at] !== LF && bytes[this.at] !== CR) this.at += 1;
      } else if (KIND[byte] === WHITE) this.at += 1;
      else return;
    }
  }

  /** The name at `at`, its slash passed: `#` and two hex digits are one character, as every reader has it. */
  name(): string {
    const { bytes, end } = this;
    const start = this.at;
    let escaped = false;
    while (this.at < end && KIND[bytes[this.at]!] === REGULAR) {
      if (bytes[this.at] === HASH) escaped = true;
      this.at += 1;
    }
    const written = latin(bytes, start, Math.min(this.at, start + NAME_MAX));
    return escaped
      ? written.replace(/#([0-9a-f]{2})/gi, (_, code: string) =>
          String.fromCharCode(Number.parseInt(code, 16)),
        )
      : written;
  }

  /** Past the string at `at`, its opening bracket passed; answers where it ends. */
  skipString(): number {
    const { bytes, end } = this;
    for (let open = 1; this.at < end; this.at += 1) {
      const byte = bytes[this.at]!;
      if (byte === BACKSLASH) this.at += 1;
      else if (byte === OPEN) open += 1;
      else if (byte === CLOSE && --open === 0) {
        this.at += 1;
        return this.at - 1;
      }
    }
    this.at = Math.min(this.at, end);
    return end;
  }

  skipHexString(): number {
    const { bytes, end } = this;
    while (this.at < end && bytes[this.at] !== MORE) this.at += 1;
    const closed = this.at;
    if (this.at < end) this.at += 1;
    return closed;
  }

  word(): string {
    const { bytes, end } = this;
    const start = this.at;
    while (this.at < end && KIND[bytes[this.at]!] === REGULAR) this.at += 1;
    return latin(bytes, start, Math.min(this.at, start + NAME_MAX));
  }

  /** The next value; null where what is there is none. */
  value(): Value {
    const next = this.next(0);
    return next instanceof Word ? null : next;
  }

  private next(depth: number): Value | Word {
    this.skipSpace();
    const { bytes, end } = this;
    if (this.at >= end) return NOTHING_LEFT;
    const byte = bytes[this.at]!;
    if (KIND[byte] === REGULAR) return this.regular();
    this.at += 1;
    if (byte === SLASH) return new Name(this.name());
    if (byte === OPEN) {
      const start = this.at;
      return new RawString(bytes.subarray(start, this.skipString()), false);
    }
    if (byte === LESS) {
      if (bytes[this.at] !== LESS) {
        const start = this.at;
        return new RawString(bytes.subarray(start, this.skipHexString()), true);
      }
      this.at += 1;
      return depth < DEPTH_MAX ? this.dict(depth + 1) : null;
    }
    if (byte === MORE) {
      if (bytes[this.at] === MORE) this.at += 1;
      return END_DICT;
    }
    if (byte === OPEN_LIST) return depth < DEPTH_MAX ? this.list(depth + 1) : null;
    return byte === CLOSE_LIST ? END_LIST : null;
  }

  /** A number, a reference, or a word that is no value. */
  private regular(): Value | Word {
    const word = this.word();
    const number = numberOf(word);
    if (number === null) {
      if (word === 'true') return true;
      if (word === 'false') return false;
      return word === 'null' ? null : new Word(word);
    }
    if (number < 0) return number;
    const back = this.at;
    this.skipSpace();
    if (this.generation()) {
      this.skipSpace();
      if (this.bytes[this.at] === 0x52 && KIND[this.bytes[this.at + 1] ?? 32] !== REGULAR) {
        this.at += 1;
        return new Ref(Math.trunc(number));
      }
    }
    this.at = back;
    return number;
  }

  /** Past a number, where one is next. */
  private generation(): boolean {
    const first = this.bytes[this.at];
    if (this.at >= this.end || first === undefined || first > 0x39) return false;
    return numberOf(this.word()) !== null;
  }

  private list(depth: number): Value {
    const items: Value[] = [];
    for (;;) {
      const before = this.at;
      const item = this.next(depth);
      if (item === END_LIST || item === NOTHING_LEFT) break;
      if (item instanceof Word) {
        if (!endsObject(item)) continue;
        this.at = before;
        break;
      }
      items.push(item);
    }
    return items;
  }

  private dict(depth: number): Value {
    const entries = new Map<string, Value>();
    for (;;) {
      const before = this.at;
      const key = this.next(depth);
      if (key === END_DICT || key === NOTHING_LEFT) break;
      if (key instanceof Word && endsObject(key)) {
        this.at = before;
        break;
      }
      if (!(key instanceof Name)) continue;
      const start = this.at;
      const value = this.next(depth);
      if (value === END_DICT || value === NOTHING_LEFT) break;
      if (value instanceof Word) {
        if (endsObject(value)) {
          this.at = start;
          break;
        }
        continue;
      }
      entries.set(key.name, value);
    }
    return entries;
  }
}

const endsObject = ({ word }: Word): boolean => word === 'endobj' || word === 'stream';

export function numberOf(word: string): number | null {
  const first = word.charCodeAt(0);
  if (!((first >= 0x30 && first <= 0x39) || first === 0x2b || first === 0x2d || first === 0x2e))
    return null;
  const value = Number(word);
  if (Number.isFinite(value)) return value;
  const start = Number.parseFloat(word);
  return Number.isFinite(start) ? start : 0;
}

export function latin(bytes: Uint8Array, start: number, end: number): string {
  let text = '';
  for (let at = start; at < end; at += 1) text += String.fromCharCode(bytes[at]!);
  return text;
}

/** The bytes a string holds, where they are asked for: hex pairs read, escapes undone. */
export function stringBytes({ bytes, hex }: RawString): Uint8Array {
  const out: number[] = [];
  if (hex) {
    let high = -1;
    for (const byte of bytes) {
      const digit = hexDigit(byte);
      if (digit < 0) continue;
      if (high < 0) high = digit;
      else {
        out.push(high * 16 + digit);
        high = -1;
      }
    }
    if (high >= 0) out.push(high * 16);
    return Uint8Array.from(out);
  }
  const ESCAPES: Readonly<Record<string, number>> = { n: 10, r: 13, t: 9, b: 8, f: 12 };
  for (let at = 0; at < bytes.length; at += 1) {
    const byte = bytes[at]!;
    if (byte !== BACKSLASH) {
      out.push(byte);
      continue;
    }
    const next = bytes[++at] ?? BACKSLASH;
    if (next >= 0x30 && next <= 0x37) {
      let code = next - 0x30;
      for (let more = 0; more < 2 && bytes[at + 1]! >= 0x30 && bytes[at + 1]! <= 0x37; more += 1)
        code = code * 8 + bytes[++at]! - 0x30;
      out.push(code & 0xff);
    } else if (next === CR || next === LF) {
      if (next === CR && bytes[at + 1] === LF) at += 1;
    } else out.push(ESCAPES[String.fromCharCode(next)] ?? next);
  }
  return Uint8Array.from(out);
}
