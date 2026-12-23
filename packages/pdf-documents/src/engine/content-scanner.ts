// A page's content stream read token by token (ISO 32000-1, 7.2 and 7.8.2): its operators, its operands' names, where
// each stands. Strings, inline pictures and comments are stepped over, never read as operators. Pure: decoded bytes in.

const WHITE = new Set([0x00, 0x09, 0x0a, 0x0c, 0x0d, 0x20]);
const DELIMITERS = new Set([0x28, 0x29, 0x3c, 0x3e, 0x5b, 0x5d, 0x7b, 0x7d, 0x2f, 0x25]);
const UTF8 = new TextDecoder();
const OTHER: ContentValue = { kind: 'other' };

/** An operand as far as a content stream is read here: a name, or anything else. */
export type ContentValue =
  { readonly kind: 'name'; readonly name: string } | { readonly kind: 'other' };

export type ContentToken =
  | { readonly kind: 'value'; readonly value: ContentValue }
  | { readonly kind: 'open'; readonly bracket: 'dict' | 'array' }
  | { readonly kind: 'close'; readonly bracket: 'dict' | 'array' }
  | { readonly kind: 'operator'; readonly word: string };

/** A content stream read token by token. */
export class ContentScanner {
  at = 0;
  readonly bytes: Uint8Array;
  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
  }

  /** Steps over white bytes and comments, to where the next token starts. */
  skipSpace(): void {
    const { bytes } = this;
    while (this.at < bytes.length) {
      const byte = bytes[this.at]!;
      if (WHITE.has(byte)) this.at += 1;
      else if (byte === 0x25) {
        while (this.at < bytes.length && bytes[this.at] !== 0x0a && bytes[this.at] !== 0x0d)
          this.at += 1;
      } else return;
    }
  }

  #regular(): string {
    const { bytes } = this;
    const start = this.at;
    while (
      this.at < bytes.length &&
      !WHITE.has(bytes[this.at]!) &&
      !DELIMITERS.has(bytes[this.at]!)
    )
      this.at += 1;
    let word = '';
    for (let at = start; at < this.at; at += 1) word += String.fromCharCode(bytes[at]!);
    return word;
  }

  /** A name as the writer reads one: each byte a character, or, where any is escaped (`#xx`), all of it as UTF-8. */
  #name(): string {
    this.at += 1;
    const name = this.#regular();
    if (!name.includes('#')) return name;
    const bytes = name.replace(/#([0-9A-Fa-f]{2})/g, (_, hex: string) =>
      String.fromCharCode(parseInt(hex, 16)),
    );
    return UTF8.decode(Uint8Array.from(bytes, (char) => char.charCodeAt(0)));
  }

  /** Steps over a literal string, its nesting and escapes. */
  #string(): void {
    const { bytes } = this;
    let depth = 0;
    while (this.at < bytes.length) {
      const byte = bytes[this.at]!;
      this.at += 1;
      if (byte === 0x5c) this.at += 1;
      else if (byte === 0x28) depth += 1;
      else if (byte === 0x29 && --depth === 0) return;
    }
  }

  /** Steps over an inline picture's data, to the `EI` that ends it. */
  inlineData(): void {
    const { bytes } = this;
    // One white byte follows `ID`; the data ends at a white byte, `EI`, then a white byte or the end.
    this.at += 1;
    while (this.at < bytes.length) {
      if (
        WHITE.has(bytes[this.at]!) &&
        bytes[this.at + 1] === 0x45 &&
        bytes[this.at + 2] === 0x49 &&
        (this.at + 3 >= bytes.length || WHITE.has(bytes[this.at + 3]!))
      ) {
        this.at += 1;
        return;
      }
      this.at += 1;
    }
  }

  next(): ContentToken | null {
    this.skipSpace();
    const { bytes } = this;
    if (this.at >= bytes.length) return null;
    const byte = bytes[this.at]!;
    if (byte === 0x2f) return { kind: 'value', value: { kind: 'name', name: this.#name() } };
    if (byte === 0x28) {
      this.#string();
      return { kind: 'value', value: OTHER };
    }
    if (byte === 0x3c) {
      if (bytes[this.at + 1] === 0x3c) {
        this.at += 2;
        return { kind: 'open', bracket: 'dict' };
      }
      while (this.at < bytes.length && bytes[this.at] !== 0x3e) this.at += 1;
      this.at += 1;
      return { kind: 'value', value: OTHER };
    }
    if (byte === 0x3e) {
      this.at += bytes[this.at + 1] === 0x3e ? 2 : 1;
      return { kind: 'close', bracket: 'dict' };
    }
    if (byte === 0x5b || byte === 0x5d) {
      this.at += 1;
      return { kind: byte === 0x5b ? 'open' : 'close', bracket: 'array' };
    }
    if (byte === 0x7b || byte === 0x7d || byte === 0x29) {
      this.at += 1;
      return { kind: 'value', value: OTHER };
    }
    const word = this.#regular();
    return /^[+\-.\d]/.test(word) || word === 'true' || word === 'false' || word === 'null'
      ? { kind: 'value', value: OTHER }
      : { kind: 'operator', word };
  }
}
