// Where a page object is drawn (opening.md "What is read"): its own matrix as the reader holds it, carried onto the
// page through the forms it sits in. Shared by every read that walks a page's objects.
import type { PageMatrix } from '../engine-contract';
import type { ReaderFile } from './reader-file';

export const IDENTITY: PageMatrix = [1, 0, 0, 1, 0, 0];

/** `inner` then `outer`: a matrix of a form's content, carried onto the page through the form's own. */
export function compose(inner: PageMatrix, outer: PageMatrix): PageMatrix {
  const [a, b, c, d, e, f] = inner;
  const [A, B, C, D, E, F] = outer;
  return [
    a * A + b * C,
    a * B + b * D,
    c * A + d * C,
    c * B + d * D,
    e * A + f * C + E,
    e * B + f * D + F,
  ];
}

/** An object's matrix as the reader holds it, each part held within reach of the page; null where none is read.
 *  `at`: 24 bytes of the reader's memory to read it into. */
export function matrixOf(file: ReaderFile, object: number, at: number): PageMatrix | null {
  if (!file.p.FPDFPageObj_GetMatrix(object, at)) return null;
  return [0, 4, 8, 12, 16, 20].map((offset) =>
    file.held(file.runtime.getValue(at + offset, 'float')),
  ) as unknown as PageMatrix;
}
