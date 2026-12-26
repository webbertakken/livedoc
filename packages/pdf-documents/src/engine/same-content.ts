// Whether a value draws the same in the file as signed and as stored (docs/specs/035-pdf-documents/signing.md "What
// came after a signature is said whole"): by what stands at every reference, not by its number, for a program may
// write the same resources anew under another. Bounded with the walks it follows.
import { PdfDict, PdfRef, PdfStream, type PDF, type PdfObject } from '@libpdf/core';
import type { WalkBudget } from './object-walk';
import { Refused } from './pdf-syntax-read';
import { sameBytes, sameValue, syntaxOf } from './syntax-values';

type Held = PdfObject | undefined | null;

/** Whether `a` in `before` and `b` in `now` say the same, whatever number each part stands at. */
export function sameContent(
  before: PDF,
  a: Held,
  now: PDF,
  b: Held,
  moved: ReadonlySet<number>,
  budget: WalkBudget,
): boolean {
  const compared = new Set<string>();
  const left: [Held, Held][] = [[a, b]];
  for (let pair = left.pop(); pair; pair = left.pop()) {
    let [one, other] = pair;
    const names = pair.flatMap((each) => (each instanceof PdfRef ? [each.objectNumber] : []));
    if (one instanceof PdfRef || other instanceof PdfRef) {
      // Two that lead back to where they were being compared are the same as far as they go.
      const key = [one, other]
        .map((each) => (each instanceof PdfRef ? each.objectNumber : '-'))
        .join('/');
      if (one instanceof PdfRef && other instanceof PdfRef) {
        if (compared.has(key)) continue;
        compared.add(key);
      }
      budget.left -= 1;
      if (budget.left < 0) throw new Refused('objects');
      if (one instanceof PdfRef) one = before.getObject(one);
      if (other instanceof PdfRef) other = now.getObject(other);
    }
    if (!one || !other) {
      // Nothing, and the null object, are the same to every reader (ISO 32000-2, 7.3.9).
      const says = [one, other].some((each) => each && each.type !== 'null');
      // One that moved and that the writer finds nothing at may be found by another reader.
      if (says || names.some((number) => moved.has(number))) return false;
      continue;
    }
    if (one instanceof PdfStream !== other instanceof PdfStream) return false;
    if (one instanceof PdfStream && other instanceof PdfStream && !sameBytes(one.data, other.data))
      return false;
    if (one instanceof PdfDict && other instanceof PdfDict) {
      const packed = one instanceof PdfStream;
      const keys = new Set([...one, ...other].map(([key]) => key.value));
      for (const key of keys)
        if (!packed || key !== 'Length') left.push([one.get(key), other.get(key)]);
    } else if (one.type === 'array' && other.type === 'array') {
      const [items, others] = [one.toArray(), other.toArray()];
      if (items.length !== others.length) return false;
      items.forEach((item, at) => left.push([item, others[at]]));
    } else if (!sameValue(syntaxOf(one), syntaxOf(other))) return false;
  }
  return true;
}
