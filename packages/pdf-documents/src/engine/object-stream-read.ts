// The objects packed in one object stream (ISO 32000-2, 7.5.7) of an addition to a PDF, read strictly by LiveDoc's own
// reader (docs/specs/035-pdf-documents/signing.md "What came after a signature is said whole"). Null where anything
// in it could be read another way. Pure but for inflating the stream.
import { Refused, Scanner, type SyntaxValue } from './pdf-syntax-read';
import {
  flateFilterOf,
  inflated,
  TAIL_BOUNDS,
  type TailObject,
  Unread,
} from './signature-tail-read';

export type PackedObject = { readonly number: number; readonly value: SyntaxValue };

/** The objects `object` packs, in the order it lists them, inflated to `most` bytes; null where it can't be read. */
export async function packedObjects(
  object: TailObject,
  most: number,
): Promise<readonly PackedObject[] | null> {
  if (object.value.kind !== 'dict' || !object.stream) return null;
  const { entries } = object.value;
  const type = entries.get('Type');
  const count = entries.get('N');
  const first = entries.get('First');
  const filter = flateFilterOf(object.value);
  if (type?.kind !== 'name' || type.value !== 'ObjStm') return null;
  if (count?.kind !== 'number' || first?.kind !== 'number') return null;
  if (filter === 'other' || entries.has('DecodeParms')) return null;
  try {
    const data = filter === 'flate' ? await inflated(object.stream, most) : object.stream;
    const head = new Scanner(data.subarray(0, first.value), TAIL_BOUNDS);
    const listed: { number: number; at: number }[] = [];
    for (let n = 0; n < count.value; n += 1) {
      const number = head.integer();
      const offset = head.integer();
      if (number === null || offset === null) return null;
      listed.push({ number, at: first.value + offset });
    }
    head.skipWhite();
    if (!head.done) return null;
    const packed: PackedObject[] = [];
    for (const [index, { number, at }] of listed.entries()) {
      const end = listed[index + 1]?.at ?? data.length;
      const scanner = new Scanner(data.subarray(at, end), TAIL_BOUNDS);
      const value = scanner.value(0);
      scanner.skipWhite();
      if (!scanner.done) return null;
      packed.push({ number, value });
    }
    return packed;
  } catch (error) {
    if (error instanceof Refused || error instanceof Unread) return null;
    throw error;
  }
}
