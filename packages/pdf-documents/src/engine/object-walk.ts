// Which moved objects something in a PDF reaches (docs/specs/035-pdf-documents/signing.md "What came after a signature
// is said whole"): from a value, through every reference, to where the walk is told to stop. What was walked and
// reached nothing is not walked again. Bounded: past its budget it throws, never an answer cut short.
import { PdfRef, type PDF, type PdfObject } from '@libpdf/core';
import { Refused } from './pdf-syntax-read';

/** How many objects every walk over one file may look through together. */
export type WalkBudget = { left: number };

export type ObjectWalk = {
  /** The moved objects `from` reaches, the objects it stops at left out. */
  readonly reached: (from: readonly (PdfObject | undefined | null)[]) => ReadonlySet<number>;
};

export function objectWalk(
  pdf: PDF,
  moved: ReadonlySet<number>,
  stops: ReadonlySet<number>,
  budget: WalkBudget,
): ObjectWalk {
  const clean = new Set<number>();
  return {
    reached: (from) => {
      const seen = new Set<number>();
      const hits = new Set<number>();
      const left: PdfObject[] = from.filter((object) => object !== undefined && object !== null);
      for (let object = left.pop(); object; object = left.pop()) {
        if (object instanceof PdfRef) {
          const number = object.objectNumber;
          if (stops.has(number) || seen.has(number) || clean.has(number)) continue;
          seen.add(number);
          if (moved.has(number)) hits.add(number);
          budget.left -= 1;
          if (budget.left < 0) throw new Refused('objects');
          const named = pdf.getObject(object);
          if (named) left.push(named);
        } else if (object.type === 'array') left.push(...object.toArray());
        else if (object.type === 'dict' || object.type === 'stream')
          for (const [, value] of object) left.push(value);
      }
      if (hits.size === 0) for (const number of seen) clean.add(number);
      return hits;
    },
  };
}
