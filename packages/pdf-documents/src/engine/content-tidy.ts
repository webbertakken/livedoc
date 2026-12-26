// What a content stream holds and draws nothing with (docs/specs/035-pdf-documents/redaction-and-protection.md "What
// each row reads and removes"): comments, operators no reader knows, operands an operator does not take, and entries of
// marked content LiveDoc does not know. What is left is kept byte for byte. Pure: decoded bytes in, decoded bytes out.
import { ContentScanner, type ContentToken } from './content-scanner';
import { DICTIONARIES } from './file-grammar';

/** Every operator (ISO 32000-2, annex A), and the most operands it takes. */
const OPERANDS: ReadonlyMap<string, number> = new Map<string, number>([
  ...['q', 'Q', 'h', 'S', 's', 'f', 'F', 'f*', 'B', 'B*', 'b', 'b*', 'n', 'W', 'W*'].map(none),
  ...['BT', 'ET', 'T*', 'BI', 'EI', 'EMC', 'BX', 'EX'].map(none),
  ...['w', 'J', 'j', 'M', 'ri', 'i', 'gs', 'Tc', 'Tw', 'Tz', 'TL', 'Tr', 'Ts'].map(one),
  ...['Tj', 'TJ', "'", 'CS', 'cs', 'G', 'g', 'sh', 'Do', 'MP', 'BMC'].map(one),
  ...['d', 'm', 'l', 'Tf', 'Td', 'TD', 'DP', 'BDC', 'd0'].map(two),
  ...['RG', 'rg', '"'].map((word): [string, number] => [word, 3]),
  ...['v', 'y', 're', 'K', 'k'].map((word): [string, number] => [word, 4]),
  ...['cm', 'c', 'Tm', 'd1'].map((word): [string, number] => [word, 6]),
  // As many as the space has colours, and a pattern's name.
  ...['SC', 'SCN', 'sc', 'scn'].map((word): [string, number] => [word, 33]),
  ['ID', Infinity],
]);
function none(word: string): [string, number] {
  return [word, 0];
}
function one(word: string): [string, number] {
  return [word, 1];
}
function two(word: string): [string, number] {
  return [word, 2];
}
/** Those that take strings: the ones that show them, and the ones that say something of what they mark. */
const TAKE_STRINGS: ReadonlySet<string> = new Set(['Tj', 'TJ', "'", '"', 'BDC', 'DP', 'ID']);
const MARKS: ReadonlySet<string> = new Set(['BDC', 'DP']);
const MARK_ENTRIES: ReadonlySet<string> = new Set(
  Object.entries(DICTIONARIES.MarkedContent!.entries).flatMap(([key, shape]) =>
    shape.is === 'row' ? [] : [key],
  ),
);

const COMMENT = 0x25;
const SPACE = Uint8Array.of(0x20);

/** What a content stream holds that draws nothing, and the stream without it. */
export type Tidied = {
  readonly bytes: Uint8Array;
  /** How many comments, which go whatever is ticked. */
  readonly comments: number;
  /** How many things else no reader reads; they go where asked. */
  readonly unknown: number;
};

type Span = { readonly from: number; readonly to: number };

function without(bytes: Uint8Array, cuts: readonly Span[]): Uint8Array {
  if (cuts.length === 0) return bytes;
  const parts: Uint8Array[] = [];
  let at = 0;
  for (const { from, to } of cuts.toSorted((a, b) => a.from - b.from)) {
    // One cut may lie within another.
    if (to <= at) continue;
    parts.push(bytes.subarray(at, Math.max(at, from)), SPACE);
    at = to;
  }
  parts.push(bytes.subarray(at));
  const whole = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let put = 0;
  for (const part of parts) {
    whole.set(part, put);
    put += part.length;
  }
  return whole;
}

/** The comments between two tokens, from `from` to `to`: all that is there but white bytes. */
const commentIn = (bytes: Uint8Array, from: number, to: number): Span[] => {
  const start = bytes.subarray(from, to).indexOf(COMMENT);
  return start < 0 ? [] : [{ from: from + start, to }];
};

/** A program of the page description's language, a function or a character map, without its comments. */
export function withoutComments(program: Uint8Array): Uint8Array {
  if (!program.includes(COMMENT)) return program;
  const scanner = new ContentScanner(program);
  const cuts: Span[] = [];
  for (;;) {
    const from = scanner.at;
    scanner.skipSpace();
    cuts.push(...commentIn(program, from, scanner.at));
    if (!scanner.next()) return without(program, cuts);
  }
}

/** An operand as it stands: a value, or a list or dictionary whole. */
type Operand = Span & {
  readonly holdsString: boolean;
  /** The entries of a dictionary nobody knows, each with its value. */
  readonly unknown: readonly Span[];
};

/** Reads one operand after another until an operator, or the end. */
class OperandReader {
  readonly #scanner: ContentScanner;
  readonly comments: Span[] = [];

  constructor(scanner: ContentScanner) {
    this.#scanner = scanner;
  }

  #next(): { token: ContentToken; from: number } | null {
    const before = this.#scanner.at;
    this.#scanner.skipSpace();
    this.comments.push(...commentIn(this.#scanner.bytes, before, this.#scanner.at));
    const from = this.#scanner.at;
    const token = this.#scanner.next();
    return token && { token, from };
  }

  #isString(from: number): boolean {
    const byte = this.#scanner.bytes[from];
    return byte === 0x28 || byte === 0x3c;
  }

  /** The operands before the next operator, and it; no word at the end of the content. */
  statement(): { operands: Operand[]; word: string | null; from: number } {
    const operands: Operand[] = [];
    for (;;) {
      const read = this.#next();
      if (!read) return { operands, word: null, from: this.#scanner.at };
      const { token, from } = read;
      if (token.kind === 'operator') return { operands, word: token.word, from };
      if (token.kind === 'open') operands.push(this.#group(from, token.bracket));
      else
        operands.push({
          ...{ from, to: this.#scanner.at, unknown: [] },
          holdsString:
            token.kind === 'value' && token.value.kind === 'other' && this.#isString(from),
        });
    }
  }

  #group(from: number, bracket: 'dict' | 'array'): Operand {
    let holdsString = false;
    let key: { name: string; from: number } | null = null;
    const unknown: Span[] = [];
    for (;;) {
      const read = this.#next();
      if (!read) break;
      const { token, from: at } = read;
      if (token.kind === 'close') break;
      if (token.kind === 'open')
        holdsString = this.#group(at, token.bracket).holdsString || holdsString;
      else if (token.kind === 'value' && token.value.kind === 'other')
        holdsString ||= this.#isString(at);
      if (bracket !== 'dict') continue;
      if (key === null) {
        if (token.kind === 'value' && token.value.kind === 'name')
          key = { name: token.value.name, from: at };
        continue;
      }
      if (!MARK_ENTRIES.has(key.name)) unknown.push({ from: key.from, to: this.#scanner.at });
      key = null;
    }
    return { from, to: this.#scanner.at, holdsString, unknown };
  }
}

/** What a content stream holds that draws nothing; null where it cannot be told from an inline picture's own bytes. */
export function tidied(content: Uint8Array, unknownToo: boolean): Tidied | null {
  const scanner = new ContentScanner(content);
  const reader = new OperandReader(scanner);
  const unknown: Span[] = [];
  let hasPicture = false;
  for (;;) {
    const { operands, word, from } = reader.statement();
    if (word === null) {
      unknown.push(...operands.map(({ from: at, to }) => ({ from: at, to })));
      break;
    }
    const most = OPERANDS.get(word);
    const to = scanner.at;
    if (most === undefined) {
      // After an inline picture this may be its data, read past where it seemed to end.
      if (hasPicture) return null;
      unknown.push({ from: operands[0]?.from ?? from, to });
      continue;
    }
    if (word === 'ID') {
      scanner.inlineData();
      hasPicture = true;
    }
    const over = operands.slice(0, Math.max(0, operands.length - most));
    const taken = operands.slice(over.length);
    unknown.push(...over.map(({ from: at, to: end }) => ({ from: at, to: end })));
    if (!TAKE_STRINGS.has(word) && taken.some(({ holdsString }) => holdsString))
      unknown.push({ from: taken[0]!.from, to });
    else if (MARKS.has(word)) unknown.push(...taken.flatMap((each) => each.unknown));
  }
  const { comments } = reader;
  return {
    bytes: without(content, unknownToo ? [...comments, ...unknown] : comments),
    comments: comments.length,
    unknown: unknown.length,
  };
}
