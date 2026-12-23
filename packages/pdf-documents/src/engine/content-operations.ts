// A content stream read operator by operator, each with its operands and where it stands, and written again with some
// of them replaced: what is not replaced is kept byte for byte. Pure: decoded bytes in, decoded bytes out.
import { ContentScanner } from './content-scanner';

/** One operator with its operands: where they start and end, the operands as written, and the names among them. */
export type ContentOperation = {
  readonly word: string;
  readonly from: number;
  readonly to: number;
  readonly operands: string;
  readonly names: readonly string[];
};

/** Bytes as text, each byte one character, so each is written back as it was. */
const textOf = (bytes: Uint8Array): string =>
  Array.from(bytes, (byte) => String.fromCharCode(byte)).join('');

const bytesOf = (text: string): Uint8Array => Uint8Array.from(text, (char) => char.charCodeAt(0));

/** A number as content writes it: no exponent, no trailing zeros. */
export const written = (value: number): string => String(+value.toFixed(6));

/** The numbers operands name; null where one is no number. */
export function numbersIn(operands: string): number[] | null {
  const numbers = operands.trim().split(/\s+/).map(Number);
  return operands.trim() !== '' && numbers.every(Number.isFinite) ? numbers : null;
}

/** Every operator of `words` in a content stream, with its operands; inline pictures are stepped over. */
export function* operationsOf(
  content: Uint8Array,
  words: ReadonlySet<string>,
): Generator<ContentOperation> {
  const scanner = new ContentScanner(content);
  let from: number | null = null;
  let names: string[] = [];
  for (;;) {
    scanner.skipSpace();
    const at = scanner.at;
    const token = scanner.next();
    if (!token) return;
    if (token.kind !== 'operator') {
      from ??= at;
      if (token.kind === 'value' && token.value.kind === 'name') names.push(token.value.name);
      continue;
    }
    if (words.has(token.word))
      yield {
        word: token.word,
        from: from ?? at,
        to: scanner.at,
        operands: textOf(content.subarray(from ?? at, at)).trim(),
        names,
      };
    if (token.word === 'ID') scanner.inlineData();
    from = null;
    names = [];
  }
}

/** A content stream with parts of it replaced, in the order they stand. */
export class ReplacedContent {
  readonly #content: Uint8Array;
  readonly #parts: Uint8Array[] = [];
  #at = 0;

  constructor(content: Uint8Array) {
    this.#content = content;
  }

  /** Whether anything was replaced. */
  get changed(): boolean {
    return this.#parts.length > 0;
  }

  put({ from, to }: Pick<ContentOperation, 'from' | 'to'>, text: string): void {
    this.#parts.push(this.#content.subarray(this.#at, from), bytesOf(text));
    this.#at = to;
  }

  bytes(): Uint8Array {
    const parts = [...this.#parts, this.#content.subarray(this.#at)];
    const whole = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
    let at = 0;
    for (const part of parts) {
      whole.set(part, at);
      at += part.length;
    }
    return whole;
  }
}
