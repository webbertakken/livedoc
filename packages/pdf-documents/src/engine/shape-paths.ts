// A shape's path in the reader (docs/specs/035-pdf-documents/objects.md "Shapes": A shape of the file's own): one the
// page draws read as an added shape holds it, carried onto the page by its matrix, its line's width and dashes with it;
// and an added one's drawn again segment by segment. A form's own drawing, a shading, and a path coloured by a pattern
// are none: an added shape holds plain colours alone.
import type { AddedShapeEntry } from '../added-shape';
import type { PageMatrix, PagePoint } from '../engine-contract';
import { PDF_SHAPE_PATH_MAX_DASHES, PDF_SHAPE_PATH_MAX_POINTS } from '../limits';
import { ShapeLook } from '../shape-look';
import { ShapePath, type ShapeCap, type ShapeJoin } from '../shape-path';
import { clipBoxOf } from './object-crop';
import { matrixOf } from './object-matrix';
import type { ReaderFile } from './reader-file';
import { readShapeLook } from './shape-looks';

// FPDF_PAGEOBJ_PATH; FPDF_SEGMENT_BEZIERTO and FPDF_SEGMENT_MOVETO.
const OBJECT_PATH = 2;
const SEGMENT_BEZIER = 1;
const SEGMENT_MOVE = 2;
// FPDF_FILLMODE_ALTERNATE: the even-odd rule.
const FILL_EVEN_ODD = 1;
// FPDF_LINECAP_ROUND, FPDF_LINECAP_PROJECTING_SQUARE, FPDF_LINEJOIN_ROUND and FPDF_LINEJOIN_BEVEL, by their numbers.
const CAPS: readonly (ShapeCap | undefined)[] = [undefined, 'round', 'square'];
const JOINS: readonly (ShapeJoin | undefined)[] = [undefined, 'round', 'bevel'];
// The least opacity an added shape holds.
const OPACITY_MIN = 0.1;
// How far past a clip a path may reach before it is said to be cut by it, in points.
const CUT_PAST_PT = 0.01;

/** A coordinate as an entry holds it: a thousandth of a point. */
const held = (value: number): number => Math.round(value * 1000) / 1000;

/** The path's segments carried onto the page by `placed`; null where it has none, or past PDF_SHAPE_PATH_MAX_POINTS. */
function segmentsOf(
  file: ReaderFile,
  object: number,
  [a, b, c, d, e, f]: PageMatrix,
  at: number,
): { segments: string; points: number[] } | null {
  const { p } = file;
  const count = p.FPDFPath_CountSegments(object);
  if (count <= 0 || count > PDF_SHAPE_PATH_MAX_POINTS) return null;
  let segments = '';
  const points: number[] = [];
  let handles = 0;
  for (let step = 0; step < count; step += 1) {
    const segment = p.FPDFPath_GetPathSegment(object, step);
    if (!segment || !p.FPDFPathSegment_GetPoint(segment, at, at + 4)) return null;
    const x = file.held(file.runtime.getValue(at, 'float'));
    const y = file.held(file.runtime.getValue(at + 4, 'float'));
    points.push(held(a * x + c * y + e), held(b * x + d * y + f));
    const type = p.FPDFPathSegment_GetType(segment);
    // The reader hands a curve over a point at a time: its two handles, then its end.
    if (type === SEGMENT_BEZIER && segments) {
      handles += 1;
      if (handles === 3) {
        segments += 'C';
        handles = 0;
      }
    } else segments += type === SEGMENT_MOVE || !segments ? 'M' : 'L';
    if (p.FPDFPathSegment_GetClose(segment)) segments += 'Z';
  }
  return handles === 0 ? { segments, points } : null;
}

/** The lengths of the path's dash and how far in it starts, `scale` as long; null where it has none or too many. */
function dashOf(file: ReaderFile, object: number, scale: number) {
  const { p } = file;
  const count = p.FPDFPageObj_GetDashCount(object);
  if (count <= 0 || count > PDF_SHAPE_PATH_MAX_DASHES) return null;
  const at = file.alloc(count * 4 + 4);
  try {
    if (!p.FPDFPageObj_GetDashArray(object, at, count)) return null;
    const read = (offset: number) => held(file.held(file.runtime.getValue(at + offset, 'float')));
    const dash = Array.from({ length: count }, (_, step) => held(read(step * 4) * scale));
    const phase = p.FPDFPageObj_GetDashPhase(object, at + count * 4)
      ? held(read(count * 4) * scale)
      : 0;
    return { dash, phase };
  } finally {
    file.free(at);
  }
}

/**
 * The shape at `object` of the page as a copy holds it, an added shape; null where it is no path, is coloured by a
 * pattern, or is past an added shape's limits.
 */
export function readFileShape(
  file: ReaderFile,
  index: number,
  object: number,
): AddedShapeEntry | null {
  const { p } = file;
  return file.withPage(index, (page) => {
    const path = object >= 0 ? p.FPDFPage_GetObject(page, object) : 0;
    if (!path || p.FPDFPageObj_GetType(path) !== OBJECT_PATH) return null;
    const at = file.alloc(24);
    try {
      const look = readShapeLook(file, path, at);
      if (!look || !p.FPDFPath_GetDrawMode(path, at, at + 4)) return null;
      const evenOdd = file.runtime.getValue(at, 'i32') === FILL_EVEN_ODD;
      const stroked = file.runtime.getValue(at + 4, 'i32') !== 0;
      // An outline's colour not read is a pattern's too.
      if (look.fill === 'pattern' || (stroked && !look.stroke) || (!stroked && !look.fill))
        return null;
      const matrix = matrixOf(file, path, at);
      const read = matrix && segmentsOf(file, path, matrix, at);
      if (!matrix || !read) return null;
      // A line's width goes onto the page by its matrix's scale, as its points do.
      const scale = Math.sqrt(Math.abs(matrix[0] * matrix[3] - matrix[1] * matrix[2]));
      const lineWidth = held(look.lineWidth * scale);
      const dashed = stroked ? dashOf(file, path, scale) : null;
      const lineStyle = stroked ? ShapeLook.styleOf(dashed?.dash ?? [], lineWidth) : undefined;
      const cap = stroked ? CAPS[p.FPDFPageObj_GetLineCap(path)] : undefined;
      const join = stroked ? JOINS[p.FPDFPageObj_GetLineJoin(path)] : undefined;
      const outline: ShapePath = {
        segments: read.segments,
        ...(evenOdd ? { evenOdd } : {}),
        ...(dashed && !lineStyle ? { dash: dashed.dash } : {}),
        ...(dashed?.phase && !lineStyle ? { phase: dashed.phase } : {}),
        ...(cap ? { cap } : {}),
        ...(join ? { join } : {}),
      };
      const clip = clipBoxOf(file, path)?.map(held) as unknown as ShapePath['clip'];
      return {
        kind: 'shape',
        shape: 'path',
        points: read.points,
        closed: false,
        path: clip && cutBy(clip, outline, read.points, lineWidth) ? { ...outline, clip } : outline,
        stroke: look.stroke ?? 'none',
        fill: look.fill ?? 'none',
        ...(stroked ? { lineWidth } : {}),
        ...(lineStyle ? { lineStyle } : {}),
        opacity: Math.max(OPACITY_MIN, look.opacity),
      };
    } finally {
      file.free(at);
    }
  });
}

/** Whether a clip cuts what a path draws, its line `width` wide: most clips are the page's, and cut nothing. */
function cutBy(
  clip: NonNullable<ShapePath['clip']>,
  path: ShapePath,
  flat: readonly number[],
  width: number,
): boolean {
  const points = pointsOf(flat);
  const [left, bottom, right, top] = ShapePath.bounds(path, points);
  const past = width / 2 - CUT_PAST_PT;
  return (
    left - past < clip[0] ||
    bottom - past < clip[1] ||
    right + past > clip[2] ||
    top + past > clip[3]
  );
}

const pointsOf = (flat: readonly number[]): PagePoint[] =>
  Array.from({ length: flat.length / 2 }, (_, at) => ({ x: flat[at * 2]!, y: flat[at * 2 + 1]! }));

/** A new path drawing `path` over `points`, drawing nothing until it is given a look; 0 where it is refused. */
export function newShapePath(
  file: ReaderFile,
  path: ShapePath,
  points: readonly PagePoint[],
): number {
  const { p } = file;
  const [first, ...rest] = ShapePath.steps(path, points);
  const start = first?.points[0];
  if (!start) return 0;
  const made = p.FPDFPageObj_CreateNewPath(start.x, start.y);
  if (!made) return 0;
  for (const { kind, points: taken } of rest) {
    const [one, two, three] = taken;
    if (kind === 'Z') p.FPDFPath_Close(made);
    else if (kind === 'M') p.FPDFPath_MoveTo(made, one!.x, one!.y);
    else if (kind === 'L') p.FPDFPath_LineTo(made, one!.x, one!.y);
    else p.FPDFPath_BezierTo(made, one!.x, one!.y, two!.x, two!.y, three!.x, three!.y);
  }
  p.FPDFPath_SetDrawMode(made, path.evenOdd ? FILL_EVEN_ODD : 0, false);
  if (path.cap) p.FPDFPageObj_SetLineCap(made, CAPS.indexOf(path.cap));
  if (path.join) p.FPDFPageObj_SetLineJoin(made, JOINS.indexOf(path.join));
  return made;
}

/** The path's own dash set on it, where it holds one. */
export function dashShapePath(
  file: ReaderFile,
  object: number,
  { dash, phase = 0 }: ShapePath,
): void {
  if (!dash) return;
  const at = file.alloc(dash.length * 4);
  try {
    dash.forEach((step, index) => file.runtime.setValue(at + index * 4, step, 'float'));
    file.p.FPDFPageObj_SetDashArray(object, at, dash.length, phase);
  } finally {
    file.free(at);
  }
}
