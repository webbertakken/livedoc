// The artifacts another program marked in a page's content (docs/specs/035-pdf-documents/document-tools.md "Another
// program's headers and footers"): each marked-content section `/Artifact` whose properties name a `/Type` and a
// `/Subtype`, LiveDoc's own (`/LiveDocSet`) left out, in the order the content opens them, and whether anything is
// drawn inside. Pure: a content stream's decoded bytes in, its sections out; properties named rather than written in
// place are looked up by the caller. Strings, inline pictures and comments are stepped over, never read as operators.
import { PDF_ARTIFACT_PROPERTIES_MAX_DEPTH, PDF_ARTIFACT_SECTIONS_MAX } from '../limits';
import { HEADER_ARTIFACT, HEADER_SET_KEY } from './header-artifacts';

/** A value of a section's properties, as far as a section is judged by them. */
export type ArtifactValue =
  | { readonly kind: 'name'; readonly name: string }
  | { readonly kind: 'dict'; readonly entries: ReadonlyMap<string, ArtifactValue> }
  | { readonly kind: 'other' };

/** One section another program marked as an artifact: its type and subtype, and whether it draws anything. */
export type ArtifactSection = {
  readonly type: string;
  readonly subtype: string;
  readonly paints: boolean;
};

/** What an artifact section is, as a header and footer set or a watermark is told from the rest. */
export type ArtifactKind = 'header' | 'watermark' | 'background' | 'other';

/** The properties a page's `/Properties` names, by name; null where it names none. */
export type ArtifactProperties = (name: string) => ReadonlyMap<string, ArtifactValue> | null;

const WHITE = new Set([0x00, 0x09, 0x0a, 0x0c, 0x0d, 0x20]);
const DELIMITERS = new Set([0x28, 0x29, 0x3c, 0x3e, 0x5b, 0x5d, 0x7b, 0x7d, 0x2f, 0x25]);
// The operators that draw: text shown, paths painted, shadings, pictures and forms; an inline picture ends at `EI`.
const PAINTS = new Set([
  'Tj',
  'TJ',
  "'",
  '"',
  'S',
  's',
  'f',
  'F',
  'f*',
  'B',
  'B*',
  'b',
  'b*',
  'sh',
  'Do',
  'EI',
]);
const OTHER: ArtifactValue = { kind: 'other' };

type Token =
  | { readonly kind: 'value'; readonly value: ArtifactValue }
  | { readonly kind: 'open'; readonly bracket: 'dict' | 'array' }
  | { readonly kind: 'close'; readonly bracket: 'dict' | 'array' }
  | { readonly kind: 'operator'; readonly word: string };

/** A content stream read token by token. */
class Scanner {
  at = 0;
  readonly bytes: Uint8Array;
  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
  }

  #skipSpace(): void {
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
    return String.fromCharCode(...bytes.subarray(start, this.at));
  }

  /** A name, its `#xx` escapes read. */
  #name(): string {
    this.at += 1;
    return this.#regular().replace(/#([0-9A-Fa-f]{2})/g, (_, hex: string) =>
      String.fromCharCode(parseInt(hex, 16)),
    );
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

  next(): Token | null {
    this.#skipSpace();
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

/** A dictionary or array read from its opening bracket; other where it nests past the limit or never closes. */
function readNested(scanner: Scanner, bracket: 'dict' | 'array', depth: number): ArtifactValue {
  const items: ArtifactValue[] = [];
  for (let token = scanner.next(); token; token = scanner.next()) {
    if (token.kind === 'close') {
      if (token.bracket !== bracket || bracket === 'array') return OTHER;
      const entries = new Map<string, ArtifactValue>();
      for (let at = 0; at + 1 < items.length; at += 2) {
        const key = items[at]!;
        if (key.kind === 'name') entries.set(key.name, items[at + 1]!);
      }
      return { kind: 'dict', entries };
    }
    if (token.kind === 'open') {
      if (depth >= PDF_ARTIFACT_PROPERTIES_MAX_DEPTH) return OTHER;
      items.push(readNested(scanner, token.bracket, depth + 1));
    } else if (token.kind === 'value') items.push(token.value);
    else return OTHER;
  }
  return OTHER;
}

/** The section a `BDC`'s properties make, where it is an artifact another program marked with a type and subtype. */
function sectionOf(
  tag: ArtifactValue | undefined,
  properties: ArtifactValue | undefined,
  named: ArtifactProperties,
): Omit<ArtifactSection, 'paints'> | null {
  if (tag?.kind !== 'name' || tag.name !== HEADER_ARTIFACT || !properties) return null;
  const entries =
    properties.kind === 'dict'
      ? properties.entries
      : properties.kind === 'name'
        ? named(properties.name)
        : null;
  if (!entries || entries.has(HEADER_SET_KEY)) return null;
  const type = entries.get('Type');
  const subtype = entries.get('Subtype');
  if (type?.kind !== 'name' || subtype?.kind !== 'name') return null;
  return { type: type.name, subtype: subtype.name };
}

/**
 * Each artifact section another program marked with a type and subtype in a content stream, in the order opened, and
 * whether anything is drawn inside it; at most `PDF_ARTIFACT_SECTIONS_MAX`.
 */
export function artifactSectionsOf(
  content: Uint8Array,
  named: ArtifactProperties,
): ArtifactSection[] {
  const scanner = new Scanner(content);
  const sections: { type: string; subtype: string; paints: boolean }[] = [];
  // Every marked-content section open, an artifact's by its place in `sections`, any other's as null.
  const open: (number | null)[] = [];
  let operands: ArtifactValue[] = [];
  for (let token = scanner.next(); token; token = scanner.next()) {
    if (token.kind === 'value') {
      operands.push(token.value);
      continue;
    }
    if (token.kind === 'open') {
      operands.push(readNested(scanner, token.bracket, 1));
      continue;
    }
    if (token.kind === 'close') continue;
    const { word } = token;
    if (word === 'ID') scanner.inlineData();
    if (word === 'BMC') open.push(null);
    else if (word === 'BDC') {
      const section = sectionOf(operands.at(-2), operands.at(-1), named);
      if (section && sections.length < PDF_ARTIFACT_SECTIONS_MAX) {
        open.push(sections.length);
        sections.push({ ...section, paints: false });
      } else open.push(null);
    } else if (word === 'EMC') open.pop();
    else if (PAINTS.has(word)) for (const at of open) if (at !== null) sections[at]!.paints = true;
    operands = [];
  }
  return sections;
}

/** What a section is: a header or footer, a watermark, or any other artifact. */
export const artifactKindOf = ({ type, subtype }: Omit<ArtifactSection, 'paints'>): ArtifactKind =>
  type !== 'Pagination'
    ? 'other'
    : subtype === 'Header' || subtype === 'Footer'
      ? 'header'
      : subtype === 'Watermark'
        ? 'watermark'
        : subtype === 'Background'
          ? 'background'
          : 'other';
