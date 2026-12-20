// The strings a content stream shows, by the font each is shown in (docs/specs/035-pdf-documents/document-tools.md
// "Smallest, in the file": the glyphs a font's text uses). Pure: decoded content bytes in; for each font, by its name
// in the resources, the bytes of every string `Tj`, `TJ`, `'` and `"` show in it. Comments and inline pictures are
// stepped over; `q` saves the font set and `Q` brings it back, as the text state is part of the graphics state.

const WHITE = new Set([0x00, 0x09, 0x0a, 0x0c, 0x0d, 0x20]);
const DELIMITERS = new Set([0x28, 0x29, 0x3c, 0x3e, 0x5b, 0x5d, 0x7b, 0x7d, 0x2f, 0x25]);
const SHOWS = new Set(['Tj', "'", '"']);

type Operand =
  | { readonly kind: 'string'; readonly bytes: Uint8Array }
  | { readonly kind: 'name'; readonly name: string }
  | { readonly kind: 'array'; readonly items: Operand[] }
  | { readonly kind: 'other' };

const OTHER: Operand = { kind: 'other' };
const ESCAPES: Readonly<Record<number, number>> = {
  0x6e: 0x0a,
  0x72: 0x0d,
  0x74: 0x09,
  0x62: 0x08,
  0x66: 0x0c,
};

class Reader {
  at = 0;
  readonly bytes: Uint8Array;
  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
  }

  private skipWhite(): void {
    const { bytes } = this;
    while (this.at < bytes.length) {
      const byte = bytes[this.at]!;
      if (WHITE.has(byte)) this.at += 1;
      else if (byte === 0x25)
        while (this.at < bytes.length && bytes[this.at] !== 0x0a && bytes[this.at] !== 0x0d)
          this.at += 1;
      else return;
    }
  }

  private word(): string {
    const start = this.at;
    while (
      this.at < this.bytes.length &&
      !WHITE.has(this.bytes[this.at]!) &&
      !DELIMITERS.has(this.bytes[this.at]!)
    )
      this.at += 1;
    return String.fromCharCode(...this.bytes.subarray(start, this.at));
  }

  private literal(): Uint8Array {
    const { bytes } = this;
    const out: number[] = [];
    let depth = 1;
    this.at += 1;
    while (this.at < bytes.length) {
      const byte = bytes[this.at++]!;
      if (byte === 0x5c) {
        const next = bytes[this.at++];
        if (next === undefined) break;
        if (next >= 0x30 && next <= 0x37) {
          let value = next - 0x30;
          for (let n = 0; n < 2 && bytes[this.at]! >= 0x30 && bytes[this.at]! <= 0x37; n += 1)
            value = value * 8 + (bytes[this.at++]! - 0x30);
          out.push(value & 0xff);
        } else if (next === 0x0d || next === 0x0a) {
          if (next === 0x0d && bytes[this.at] === 0x0a) this.at += 1;
        } else out.push(ESCAPES[next] ?? next);
        continue;
      }
      if (byte === 0x28) depth += 1;
      if (byte === 0x29 && --depth === 0) break;
      out.push(byte);
    }
    return Uint8Array.from(out);
  }

  private hex(): Uint8Array {
    const { bytes } = this;
    const digits: number[] = [];
    this.at += 1;
    while (this.at < bytes.length && bytes[this.at] !== 0x3e) {
      const value = Number.parseInt(String.fromCharCode(bytes[this.at++]!), 16);
      if (!Number.isNaN(value)) digits.push(value);
    }
    this.at += 1;
    if (digits.length % 2 === 1) digits.push(0);
    const out = new Uint8Array(digits.length / 2);
    for (let n = 0; n < out.length; n += 1) out[n] = digits[2 * n]! * 16 + digits[2 * n + 1]!;
    return out;
  }

  /** The next operand or operator; null at the end. A dictionary's and an array's contents are read whole. */
  next():
    | Operand
    | { readonly kind: 'operator'; readonly word: string }
    | { readonly kind: 'close' }
    | null {
    this.skipWhite();
    const { bytes } = this;
    if (this.at >= bytes.length) return null;
    const byte = bytes[this.at]!;
    if (byte === 0x28) return { kind: 'string', bytes: this.literal() };
    if (byte === 0x3c && bytes[this.at + 1] === 0x3c) {
      this.at += 2;
      this.until(0x3e);
      return OTHER;
    }
    if (byte === 0x3c) return { kind: 'string', bytes: this.hex() };
    if (byte === 0x5b) {
      this.at += 1;
      const items: Operand[] = [];
      for (let item = this.next(); item && item.kind !== 'close'; item = this.next())
        if (item.kind !== 'operator') items.push(item);
      return { kind: 'array', items };
    }
    if (byte === 0x5d || byte === 0x3e || byte === 0x29 || byte === 0x7b || byte === 0x7d) {
      this.at += byte === 0x3e && bytes[this.at + 1] === 0x3e ? 2 : 1;
      return { kind: 'close' };
    }
    if (byte === 0x2f) {
      this.at += 1;
      return { kind: 'name', name: this.word() };
    }
    const word = this.word();
    if (word === 'ID') this.skipInlinePicture();
    return /^[+-]?[\d.]/.test(word) ? OTHER : { kind: 'operator', word };
  }

  /** Steps over a dictionary's contents up to its `>>`. */
  private until(close: number): void {
    for (let depth = 1; this.at < this.bytes.length && depth > 0;) {
      const item = this.next();
      if (!item) return;
      if (item.kind === 'close' && this.bytes[this.at - 1] === close) depth -= 1;
    }
  }

  /** An inline picture's bytes, after `ID` and one white space, up to an `EI` standing alone. */
  private skipInlinePicture(): void {
    const { bytes } = this;
    this.at += 1;
    while (this.at + 1 < bytes.length) {
      if (
        bytes[this.at] === 0x45 &&
        bytes[this.at + 1] === 0x49 &&
        WHITE.has(bytes[this.at - 1]!) &&
        (this.at + 2 >= bytes.length || WHITE.has(bytes[this.at + 2]!))
      ) {
        this.at += 2;
        return;
      }
      this.at += 1;
    }
    this.at = bytes.length;
  }
}

/** For each font name the content sets with `Tf`, the bytes of every string it shows in that font. */
export function shownStrings(content: Uint8Array): Map<string, Uint8Array[]> {
  const shown = new Map<string, Uint8Array[]>();
  const reader = new Reader(content);
  let operands: Operand[] = [];
  let font: string | null = null;
  const saved: (string | null)[] = [];
  const show = (bytes: Uint8Array) => {
    if (font === null) return;
    const list = shown.get(font) ?? [];
    list.push(bytes);
    shown.set(font, list);
  };
  for (let item = reader.next(); item; item = reader.next()) {
    if (item.kind === 'close') continue;
    if (item.kind !== 'operator') {
      operands.push(item);
      continue;
    }
    const last = operands.at(-1);
    if (item.word === 'q') saved.push(font);
    else if (item.word === 'Q') font = saved.length > 0 ? saved.pop()! : font;
    else if (item.word === 'Tf') {
      const name = operands.at(-2);
      if (name?.kind === 'name') font = name.name;
    } else if (SHOWS.has(item.word) && last?.kind === 'string') show(last.bytes);
    else if (item.word === 'TJ' && last?.kind === 'array')
      for (const each of last.items) if (each.kind === 'string') show(each.bytes);
    operands = [];
  }
  return shown;
}
