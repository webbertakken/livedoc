// LiveDoc's own reader of PDF syntax, for what the engine's reader cannot open or must not be trusted with: an FDF
// file (docs/specs/035-pdf-documents/comments.md "Import comments", security.md "Abuse cases"), and what follows the
// bake in a Participant's signed file (signing.md "The signed file is checked by the room", signature-tail-read.ts).
// `readPdfSyntax` reads objects (`n g obj … endobj`) and a trailer, never a cross-reference, never a stream's body;
// every string, nesting and count bounded, and anything it cannot read refused by name. Pure: bytes in, values out.
import { PDF_FDF_MAX_DEPTH, PDF_FDF_MAX_OBJECTS, PDF_FDF_MAX_STRING_BYTES } from '../limits';

export type SyntaxValue =
  | { readonly kind: 'number'; readonly value: number }
  | { readonly kind: 'bool'; readonly value: boolean }
  | { readonly kind: 'null' }
  | { readonly kind: 'name'; readonly value: string }
  | { readonly kind: 'string'; readonly bytes: Uint8Array }
  | { readonly kind: 'array'; readonly items: readonly SyntaxValue[] }
  | { readonly kind: 'dict'; readonly entries: ReadonlyMap<string, SyntaxValue> }
  | { readonly kind: 'ref'; readonly object: number; readonly generation: number };

export type SyntaxDict = Extract<SyntaxValue, { kind: 'dict' }>;

/** Why the syntax could not be read. */
export type SyntaxRefusal = 'syntax' | 'depth' | 'objects' | 'string';

export type SyntaxRead =
  | {
      readonly ok: true;
      readonly objects: ReadonlyMap<number, SyntaxValue>;
      readonly trailer: SyntaxDict | null;
    }
  | { readonly ok: false; readonly refusal: SyntaxRefusal };

export class Refused extends Error {
  readonly refusal: SyntaxRefusal;
  constructor(refusal: SyntaxRefusal) {
    super(refusal);
    this.refusal = refusal;
  }
}

const NULL: SyntaxValue = { kind: 'null' };
/** The longest keyword or number the syntax has room for. */
const WORD_MAX = 64;
const WHITE = new Set([0, 9, 10, 12, 13, 32]);
const DELIMITERS = new Set([...'()<>[]{}/%'].map((c) => c.charCodeAt(0)));
const ch = (c: string) => c.charCodeAt(0);
const isDigit = (b: number) => b >= 0x30 && b <= 0x39;
const isRegular = (b: number) => !WHITE.has(b) && !DELIMITERS.has(b);

const ESCAPES: Readonly<Record<string, number>> = {
  n: 10,
  r: 13,
  t: 9,
  b: 8,
  f: 12,
  '(': ch('('),
  ')': ch(')'),
  '\\': ch('\\'),
};

/** How deep values nest and how long one string runs before the syntax is refused. */
export type SyntaxBounds = {
  readonly depth: number;
  readonly stringBytes: number;
  /** A key written twice in one dictionary is refused: readers differ on which of the two counts. */
  readonly keysOnce?: boolean;
};

const FDF_BOUNDS: SyntaxBounds = {
  depth: PDF_FDF_MAX_DEPTH,
  stringBytes: PDF_FDF_MAX_STRING_BYTES,
};

export class Scanner {
  at = 0;
  readonly bytes: Uint8Array;
  readonly bounds: SyntaxBounds;
  constructor(bytes: Uint8Array, bounds: SyntaxBounds = FDF_BOUNDS) {
    this.bytes = bytes;
    this.bounds = bounds;
  }

  get done(): boolean {
    return this.at >= this.bytes.length;
  }

  peek(offset = 0): number {
    return this.bytes[this.at + offset] ?? -1;
  }

  /** Steps past white space and comments. */
  skipWhite(): void {
    for (;;) {
      const b = this.peek();
      if (WHITE.has(b)) this.at += 1;
      else if (b === ch('%')) {
        while (!this.done && this.peek() !== 10 && this.peek() !== 13) this.at += 1;
      } else return;
    }
  }

  /** A run of regular characters: a keyword or a number's text, never longer than any of them. */
  word(): string {
    const start = this.at;
    while (!this.done && isRegular(this.peek())) {
      this.at += 1;
      if (this.at - start > WORD_MAX) throw new Refused('syntax');
    }
    return String.fromCharCode(...this.bytes.subarray(start, this.at));
  }

  /** Whether the next word is `keyword`, stepping past it where it is. */
  takes(keyword: string): boolean {
    this.skipWhite();
    const start = this.at;
    if (this.word() === keyword) return true;
    this.at = start;
    return false;
  }

  /** A whole number where one is next, stepping past it; otherwise nothing moves. */
  integer(): number | null {
    this.skipWhite();
    const start = this.at;
    const text = this.word();
    if (/^\d+$/.test(text)) return Number(text);
    this.at = start;
    return null;
  }

  value(depth: number): SyntaxValue {
    if (depth >= this.bounds.depth) throw new Refused('depth');
    this.skipWhite();
    const b = this.peek();
    if (b === ch('[')) return this.array(depth);
    if (b === ch('<') && this.peek(1) === ch('<')) return this.dict(depth);
    if (b === ch('<')) return this.hex();
    if (b === ch('(')) return this.literal();
    if (b === ch('/')) return { kind: 'name', value: this.name() };
    if (isDigit(b) || b === ch('+') || b === ch('-') || b === ch('.')) return this.number();
    const word = this.word();
    if (word === 'true' || word === 'false') return { kind: 'bool', value: word === 'true' };
    if (word === 'null') return NULL;
    throw new Refused('syntax');
  }

  number(): SyntaxValue {
    const text = this.word();
    const value = Number(text);
    // One way to read each number: digits, then a point and more digits only after it, so no input backtracks.
    if (!/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(text) || !Number.isFinite(value))
      throw new Refused('syntax');
    // `n g R` is a reference: read on where the next two words make one, else step back.
    if (/^\d+$/.test(text)) {
      const after = this.at;
      const generation = this.integer();
      if (generation !== null && this.takes('R')) return { kind: 'ref', object: value, generation };
      this.at = after;
    }
    return { kind: 'number', value };
  }

  name(): string {
    this.at += 1;
    const bytes: number[] = [];
    while (!this.done && isRegular(this.peek())) {
      const b = this.peek();
      const hex = String.fromCharCode(this.peek(1), this.peek(2));
      if (b === ch('#') && /^[0-9a-f]{2}$/i.test(hex)) {
        bytes.push(parseInt(hex, 16));
        this.at += 3;
      } else {
        bytes.push(b);
        this.at += 1;
      }
      if (bytes.length > this.bounds.stringBytes) throw new Refused('string');
    }
    return new TextDecoder().decode(Uint8Array.from(bytes));
  }

  literal(): SyntaxValue {
    this.at += 1;
    const bytes: number[] = [];
    let open = 1;
    for (;;) {
      if (this.done) throw new Refused('syntax');
      if (bytes.length > this.bounds.stringBytes) throw new Refused('string');
      const b = this.peek();
      this.at += 1;
      if (b === ch('\\')) {
        const next = this.peek();
        this.at += 1;
        const escaped = ESCAPES[String.fromCharCode(next)];
        if (escaped !== undefined) bytes.push(escaped);
        else if (next >= 0x30 && next <= 0x37) {
          let octal = next - 0x30;
          for (let n = 0; n < 2 && this.peek() >= 0x30 && this.peek() <= 0x37; n += 1) {
            octal = octal * 8 + (this.peek() - 0x30);
            this.at += 1;
          }
          bytes.push(octal & 0xff);
        } else if (next === 13) {
          if (this.peek() === 10) this.at += 1;
        } else if (next !== 10 && next !== -1) bytes.push(next);
        continue;
      }
      if (b === ch('(')) open += 1;
      if (b === ch(')') && --open === 0) return { kind: 'string', bytes: Uint8Array.from(bytes) };
      if (b === 13) {
        if (this.peek() === 10) this.at += 1;
        bytes.push(10);
      } else bytes.push(b);
    }
  }

  hex(): SyntaxValue {
    this.at += 1;
    const digits: number[] = [];
    for (;;) {
      if (this.done) throw new Refused('syntax');
      const b = this.peek();
      this.at += 1;
      if (b === ch('>')) break;
      if (WHITE.has(b)) continue;
      const digit = parseInt(String.fromCharCode(b), 16);
      if (Number.isNaN(digit)) throw new Refused('syntax');
      digits.push(digit);
      if (digits.length > this.bounds.stringBytes * 2) throw new Refused('string');
    }
    if (digits.length % 2 === 1) digits.push(0);
    const bytes = new Uint8Array(digits.length / 2);
    for (let at = 0; at < bytes.length; at += 1)
      bytes[at] = digits[at * 2]! * 16 + digits[at * 2 + 1]!;
    return { kind: 'string', bytes };
  }

  array(depth: number): SyntaxValue {
    this.at += 1;
    const items: SyntaxValue[] = [];
    for (;;) {
      this.skipWhite();
      if (this.done) throw new Refused('syntax');
      if (this.peek() === ch(']')) {
        this.at += 1;
        return { kind: 'array', items };
      }
      items.push(this.value(depth + 1));
    }
  }

  dict(depth: number): SyntaxDict {
    this.at += 2;
    const entries = new Map<string, SyntaxValue>();
    for (;;) {
      this.skipWhite();
      if (this.done) throw new Refused('syntax');
      if (this.peek() === ch('>') && this.peek(1) === ch('>')) {
        this.at += 2;
        return { kind: 'dict', entries };
      }
      if (this.peek() !== ch('/')) throw new Refused('syntax');
      const key = this.name();
      if (this.bounds.keysOnce && entries.has(key)) throw new Refused('syntax');
      entries.set(key, this.value(depth + 1));
    }
  }

  /**
   * A stream's body of `length` bytes, from just after `stream` to just after `endstream`: the keyword's end of line,
   * the body, an optional end of line, then `endstream`, else refused.
   */
  streamBody(length: number): Uint8Array {
    if (this.peek() === 13) this.at += 1;
    if (this.peek() !== 10) throw new Refused('syntax');
    this.at += 1;
    const end = this.at + length;
    if (!Number.isSafeInteger(length) || length < 0 || end > this.bytes.length)
      throw new Refused('syntax');
    const body = this.bytes.subarray(this.at, end);
    this.at = end;
    if (!this.takes('endstream')) throw new Refused('syntax');
    return body;
  }

  /** Where the next `endstream` begins. */
  private endOfStream(): number {
    const end = [...'endstream'].map(ch);
    for (let at = this.at; at + end.length <= this.bytes.length; at += 1)
      if (end.every((b, n) => this.bytes[at + n] === b)) return at;
    throw new Refused('syntax');
  }

  /** How long a stream's body is up to its end mark, from just after `stream`; nothing moves. */
  lengthToEnd(): number {
    const lineEnd = this.peek() === 13 ? 2 : 1;
    return this.endOfStream() - this.at - lineEnd;
  }

  /** Steps past a stream's body, to just after `endstream`. */
  skipStream(): void {
    this.at = this.endOfStream() + 'endstream'.length;
  }
}

/** The objects and the trailer PDF syntax holds, each bounded; refused by name where it cannot be read. */
export function readPdfSyntax(bytes: Uint8Array): SyntaxRead {
  const scanner = new Scanner(bytes);
  const objects = new Map<number, SyntaxValue>();
  let trailer: SyntaxDict | null = null;
  try {
    for (;;) {
      scanner.skipWhite();
      if (scanner.done) break;
      const object = scanner.integer();
      if (object !== null) {
        if (scanner.integer() === null || !scanner.takes('obj')) throw new Refused('syntax');
        if (objects.size >= PDF_FDF_MAX_OBJECTS) throw new Refused('objects');
        const value = scanner.value(0);
        if (scanner.takes('stream')) scanner.skipStream();
        if (!scanner.takes('endobj')) throw new Refused('syntax');
        objects.set(object, value);
        continue;
      }
      const word = scanner.word();
      if (word === 'trailer') {
        const read = scanner.value(0);
        if (read.kind !== 'dict') throw new Refused('syntax');
        trailer = read;
      } else if (word === 'xref') {
        // A cross-reference is never needed: its numbers and keywords are stepped past, to the trailer.
        for (scanner.skipWhite(); !scanner.done && !scanner.takes('trailer'); scanner.skipWhite())
          if (scanner.word() === '') throw new Refused('syntax');
        if (!scanner.done) {
          const read = scanner.value(0);
          if (read.kind !== 'dict') throw new Refused('syntax');
          trailer = read;
        }
      } else if (word === 'startxref') {
        if (scanner.integer() === null) throw new Refused('syntax');
      } else throw new Refused('syntax');
    }
  } catch (error) {
    if (error instanceof Refused) return { ok: false, refusal: error.refusal };
    throw error;
  }
  return { ok: true, objects, trailer };
}

/** PDFDocEncoding's characters that differ from Latin-1 (ISO 32000-2, Annex D), by byte. */
const PDF_DOC: Readonly<Record<number, number>> = {
  0x18: 0x02d8,
  0x19: 0x02c7,
  0x1a: 0x02c6,
  0x1b: 0x02d9,
  0x1c: 0x02dd,
  0x1d: 0x02db,
  0x1e: 0x02da,
  0x1f: 0x02dc,
  0x80: 0x2022,
  0x81: 0x2020,
  0x82: 0x2021,
  0x83: 0x2026,
  0x84: 0x2014,
  0x85: 0x2013,
  0x86: 0x0192,
  0x87: 0x2044,
  0x88: 0x2039,
  0x89: 0x203a,
  0x8a: 0x2212,
  0x8b: 0x2030,
  0x8c: 0x201e,
  0x8d: 0x201c,
  0x8e: 0x201d,
  0x8f: 0x2018,
  0x90: 0x2019,
  0x91: 0x201a,
  0x92: 0x2122,
  0x93: 0xfb01,
  0x94: 0xfb02,
  0x95: 0x0141,
  0x96: 0x0152,
  0x97: 0x0160,
  0x98: 0x0178,
  0x99: 0x017d,
  0x9a: 0x0131,
  0x9b: 0x0142,
  0x9c: 0x0153,
  0x9d: 0x0161,
  0x9e: 0x017e,
  0xa0: 0x20ac,
};

/** A text string as PDF writes one: UTF-16BE or UTF-8 by its mark, else PDFDocEncoding. */
export function textOfBytes(bytes: Uint8Array): string {
  if (bytes[0] === 0xfe && bytes[1] === 0xff)
    return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf)
    return new TextDecoder().decode(bytes.subarray(3));
  let text = '';
  for (const b of bytes) text += String.fromCodePoint(PDF_DOC[b] ?? b);
  return text;
}
