// How far a shading paints, and what it can say (ISO 32000-1, 8.7.4.5). A ramp runs from colour to colour by a formula,
// along a line, between two circles or across a plane, and tells nothing of what lies at one place. A mesh, or a plane
// painted from samples, may be a picture.
import { PdfArray, PdfDict, PdfNumber, type PDF, type PdfObject } from '@libpdf/core';
import type { PageMatrix } from '../engine-contract';
import type { Box } from '../mark';
import { boundsUnder } from '../redaction-boxes';
import { IDENTITY } from './object-matrix';
import { resolved } from './page-content';
import { numbersOf } from './scale-annotations';

/** A function that looks its values up in a table of samples. */
const SAMPLED = 0;
const RAMPS: ReadonlySet<number> = new Set([2, 3]);
const PLANE = 1;
const MESHES: ReadonlySet<number> = new Set([4, 5, 6, 7]);

const numberIn = (pdf: PDF, dict: PdfDict, key: string): number | null => {
  const value = resolved(pdf, dict.get(key));
  return value instanceof PdfNumber ? value.value : null;
};

const isSampled = (pdf: PDF, value: PdfObject | undefined): boolean => {
  const read = resolved(pdf, value);
  if (read instanceof PdfArray) return read.toArray().some((each) => isSampled(pdf, each));
  return !(read instanceof PdfDict) || numberIn(pdf, read, 'FunctionType') === SAMPLED;
};

/** The box a shading that may be a picture paints within, in its own space; null for a ramp. */
export function pictureBox(pdf: PDF, shading: PdfDict): Box | null {
  const everywhere: Box = [-Infinity, -Infinity, Infinity, Infinity];
  const type = numberIn(pdf, shading, 'ShadingType');
  if (type !== null && RAMPS.has(type)) return null;
  if (type === PLANE) {
    if (!isSampled(pdf, shading.get('Function'))) return null;
    const domain = numbersOf(pdf, shading.get('Domain')) ?? [0, 1, 0, 1];
    const own = numbersOf(pdf, shading.get('Matrix'));
    if (domain.length !== 4) return everywhere;
    const [x1, x2, y1, y2] = domain as [number, number, number, number];
    return boundsUnder(
      [x1, y1, x2, y2],
      own?.length === 6 ? (own as unknown as PageMatrix) : IDENTITY,
    );
  }
  const range = type !== null && MESHES.has(type) ? numbersOf(pdf, shading.get('Decode')) : null;
  if (!range || range.length < 4) return everywhere;
  const [x1, x2, y1, y2] = range as [number, number, number, number];
  return [Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)];
}
