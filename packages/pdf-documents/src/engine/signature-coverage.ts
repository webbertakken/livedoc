// What a signature covers (docs/specs/035-pdf-documents/signing.md "The signatures panel": A signature covers
// everything but itself). The one reading of a byte range: whoever needs the bytes a signature signed, or where they
// end, asks here. A range is taken only where what it leaves out is this same signature's `/Contents` and nothing
// more, in a dictionary that lies in the signed bytes and holds that range, once. What such a signature says of itself
// (its kind, time, reason and permission) is read from that dictionary too, so a later copy of it cannot say another.
// Pure: bytes in, an answer out.
import { PdfString } from '@libpdf/core';
import { PDF_SIGNATURE_DICTIONARY_MAX_BYTES, PDF_SIGNATURE_MAX_BYTES } from '../limits';
import { Refused, Scanner, type SyntaxValue } from './pdf-syntax-read';
import { nameIs, sameBytes } from './syntax-values';

/** What a signature covers, and what its own signed dictionary says. */
export type SignatureCoverage = {
  /** The first run, from the file's start to just before `/Contents`. */
  readonly first: number;
  /** Where the second run begins, just after `/Contents`. */
  readonly second: number;
  /** Where the second run ends: how many bytes the file had when it was signed. */
  readonly signedBytes: number;
  /** The signature itself, as the bytes left out hold it. */
  readonly contents: Uint8Array;
  readonly encoding: string;
  readonly time: string;
  readonly reason: string;
  /** What it allows where it certifies; 0 where it does not; null where another object of the file says so. */
  readonly permission: number | null;
};

/** Undoes a protected file's protection of one string of object `number`, `generation`; null where it cannot. */
export type Unprotect = (
  bytes: Uint8Array,
  number: number,
  generation: number,
) => Uint8Array | null;

const BRACKET_OPEN = 0x3c;
const BRACKET_CLOSE = 0x3e;
const BOUNDS = { depth: 32, stringBytes: PDF_SIGNATURE_MAX_BYTES };
/** `n g obj`, where an object begins. */
const OBJECT_START = /(\d{1,10})[\0\t\n\f\r ]+(\d{1,5})[\0\t\n\f\r ]+obj(?![A-Za-z0-9])/g;

/** The two runs of a range that begins with the file, is in order, and ends inside the file; null for any other. */
function runsOf(range: readonly number[], fileBytes: number) {
  if (range.length !== 4 || !range.every((n) => Number.isSafeInteger(n) && n >= 0)) return null;
  const [start, first, second, last] = range as unknown as [number, number, number, number];
  if (start !== 0 || first === 0 || second <= first || last === 0 || second + last > fileBytes)
    return null;
  return { first, second, end: second + last };
}

/** The bytes of the one hexadecimal string that fills `gap`: `<`, digits and white space, `>`; null for any other. */
function hexadecimalString(gap: Uint8Array): Uint8Array | null {
  if (gap[0] !== BRACKET_OPEN || gap.at(-1) !== BRACKET_CLOSE) return null;
  if (gap.length > PDF_SIGNATURE_MAX_BYTES * 2 + 2) return null;
  const scanner = new Scanner(gap, BOUNDS);
  try {
    const read = scanner.hex();
    return scanner.done && read.kind === 'string' && read.bytes.length > 0 ? read.bytes : null;
  } catch (error) {
    if (error instanceof Refused) return null;
    throw error;
  }
}

type Entry = { readonly key: string; readonly value: SyntaxValue; readonly at: number };

/**
 * The entries, each time one is written, of the dictionary at `scanner` or inside it whose `/Contents` runs from
 * `first` to `second`; null where none does.
 */
function entriesAround(scanner: Scanner, first: number, second: number): readonly Entry[] | null {
  scanner.skipWhite();
  if (scanner.peek() !== BRACKET_OPEN || scanner.peek(1) !== BRACKET_OPEN) return null;
  scanner.at += 2;
  const entries: Entry[] = [];
  let around = false;
  for (;;) {
    scanner.skipWhite();
    if (scanner.peek() === BRACKET_CLOSE && scanner.peek(1) === BRACKET_CLOSE) {
      scanner.at += 2;
      return around ? entries : null;
    }
    if (scanner.done || scanner.peek() !== '/'.charCodeAt(0)) return null;
    const key = scanner.name();
    scanner.skipWhite();
    const at = scanner.at;
    const value = scanner.value(0);
    // A signature's dictionary written inside its field's: read on from where it begins.
    if (at < first && scanner.at > second && value.kind === 'dict') {
      scanner.at = at;
      return entriesAround(scanner, first, second);
    }
    if (key === 'Contents' && at === first && scanner.at === second) around = true;
    entries.push({ key, value, at });
  }
}

/** The dictionary whose `/Contents` is what the range leaves out, and the object it stands in; null where none is. */
function dictionaryAround(file: Uint8Array, first: number, second: number, end: number) {
  const from = Math.max(0, first - PDF_SIGNATURE_DICTIONARY_MAX_BYTES);
  const before = new TextDecoder('latin1').decode(file.subarray(from, first));
  const nearest = [...before.matchAll(OBJECT_START)].at(-1);
  if (!nearest) return null;
  // Read from the signed bytes alone: a dictionary that ends past them is none.
  const scanner = new Scanner(file.subarray(0, end), BOUNDS);
  scanner.at = from + nearest.index + nearest[0].length;
  try {
    const entries = entriesAround(scanner, first, second);
    return entries && { entries, number: Number(nearest[1]), generation: Number(nearest[2]) };
  } catch (error) {
    if (error instanceof Refused) return null;
    throw error;
  }
}

/**
 * What the dictionary allows afterwards where it certifies the file: its DocMDP reference's number, 2 where it gives
 * none; 0 where it certifies nothing; null where another object says so.
 */
function permissionOf(references: SyntaxValue | undefined): number | null {
  if (references === undefined) return 0;
  if (references.kind !== 'array') return null;
  for (const reference of references.items) {
    if (reference.kind !== 'dict') return null;
    const method = reference.entries.get('TransformMethod');
    if (method?.kind === 'ref') return null;
    if (!nameIs(method, 'DocMDP')) continue;
    const parameters = reference.entries.get('TransformParams');
    if (parameters === undefined) return 2;
    if (parameters.kind !== 'dict') return null;
    const allowed = parameters.entries.get('P');
    if (allowed === undefined) return 2;
    return allowed.kind === 'number' ? allowed.value : null;
  }
  return 0;
}

const isRange = (value: SyntaxValue, range: readonly number[]): boolean =>
  value.kind === 'array' &&
  value.items.length === range.length &&
  value.items.every((item, at) => item.kind === 'number' && item.value === range[at]);

/**
 * What the signature with this byte range covers in `file`; null where it is not everything but itself. `contents` is
 * the signature as the reader hands it over, where it does.
 */
export function signatureCoverage(
  range: readonly number[],
  file: Uint8Array,
  contents: Uint8Array | null = null,
  unprotect: Unprotect | null = null,
): SignatureCoverage | null {
  const runs = runsOf(range, file.length);
  if (!runs) return null;
  const { first, second, end } = runs;
  const own = hexadecimalString(file.subarray(first, second));
  if (!own || (contents && !sameBytes(own, contents))) return null;
  const around = dictionaryAround(file, first, second, end);
  if (!around) return null;
  const { entries, number, generation } = around;
  const all = (key: string) => entries.filter((entry) => entry.key === key);
  const [written, ...rangesMore] = all('ByteRange');
  if (!written || rangesMore.length > 0 || all('Contents').length !== 1) return null;
  if (!isRange(written.value, range)) return null;
  // The last one written counts, as the reader has it: every one of them is signed.
  const said = (key: string) => all(key).at(-1)?.value;
  const words = (key: string): string => {
    const value = said(key);
    if (value?.kind !== 'string') return '';
    const bytes = unprotect ? unprotect(value.bytes, number, generation) : value.bytes;
    return bytes ? new PdfString(bytes).asString() : '';
  };
  const encoding = said('SubFilter');
  return {
    first,
    second,
    signedBytes: end,
    contents: own,
    encoding: encoding?.kind === 'name' ? encoding.value : '',
    time: words('M'),
    reason: words('Reason'),
    permission: permissionOf(said('Reference')),
  };
}

/** The bytes a signature covers, itself left out. */
export function signedContent(
  { first, second, signedBytes }: SignatureCoverage,
  file: Uint8Array,
): Uint8Array<ArrayBuffer> {
  const content = new Uint8Array(first + signedBytes - second);
  content.set(file.subarray(0, first));
  content.set(file.subarray(second, signedBytes), first);
  return content;
}
