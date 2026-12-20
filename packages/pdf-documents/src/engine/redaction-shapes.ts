// Shapes cut where redactions cover them (docs/specs/035-pdf-documents/redaction-and-protection.md "What applying does
// to the content"), in the reader's copy of a page before it applies the page's `Redact`s, which leave paths whole.
// A path drawn on the page that passes under a mark is taken off and drawn again in its place from what is outside
// every mark (RedactionCut): its inside as one path, its outline as another, in page space, in its colours, width, caps
// and joins. A curve is followed in short straight runs. A path within a form the page draws is left to the fill.
import type { Box } from '../mark';
import { RedactionCut, type CutOutline, type CutPoint } from '../redaction-cut';
import { matrixOf } from './object-matrix';
import type { ReaderFile } from './reader-file';

// FPDF_PAGEOBJ_PATH; FPDF_SEGMENT_LINETO, FPDF_SEGMENT_BEZIERTO and FPDF_SEGMENT_MOVETO.
const OBJECT_PATH = 2;
const SEGMENT_BEZIER = 1;
const SEGMENT_MOVE = 2;
/** The most dashes a pattern carries over. */
const DASHES_MOST = 16;
/** Straight runs a curve is followed in. */
const CURVE_STEPS = 12;

/** A cubic Bézier from `a` through `b` and `c` to `d`, as `CURVE_STEPS` points after `a`. */
const curve = (a: CutPoint, b: CutPoint, c: CutPoint, d: CutPoint): CutPoint[] =>
  Array.from({ length: CURVE_STEPS }, (_, step) => {
    const t = (step + 1) / CURVE_STEPS;
    const u = 1 - t;
    const at = (p: (point: CutPoint) => number) =>
      u * u * u * p(a) + 3 * u * u * t * p(b) + 3 * u * t * t * p(c) + t * t * t * p(d);
    return { x: at((point) => point.x), y: at((point) => point.y) };
  });

/** A path's outlines on the page, curves followed in straight runs; none where its matrix is not read. */
function outlinesOf(file: ReaderFile, path: number, at: number): CutOutline[] {
  const { p } = file;
  const placed = matrixOf(file, path, at);
  if (!placed) return [];
  const [a, b, c, d, e, f] = placed;
  const outlines: { points: CutPoint[]; closed: boolean }[] = [];
  let bezier: CutPoint[] = [];
  const count = Math.max(p.FPDFPath_CountSegments(path), 0);
  for (let step = 0; step < count; step += 1) {
    const segment = p.FPDFPath_GetPathSegment(path, step);
    if (!segment || !p.FPDFPathSegment_GetPoint(segment, at, at + 4)) continue;
    const x = file.runtime.getValue(at, 'float');
    const y = file.runtime.getValue(at + 4, 'float');
    const point = { x: a * x + c * y + e, y: b * x + d * y + f };
    const type = p.FPDFPathSegment_GetType(segment);
    const run = outlines.at(-1);
    if (type === SEGMENT_MOVE || !run) outlines.push({ points: [point], closed: false });
    else if (type === SEGMENT_BEZIER) {
      bezier.push(point);
      if (bezier.length === 3) {
        run.points.push(...curve(run.points.at(-1)!, bezier[0]!, bezier[1]!, bezier[2]!));
        bezier = [];
      }
    } else run.points.push(point);
    if (p.FPDFPathSegment_GetClose(segment)) outlines.at(-1)!.closed = true;
  }
  return outlines;
}

/** A new path drawing `outlines` in page space; 0 where there is nothing to draw or it cannot be made. */
function pathOf(file: ReaderFile, outlines: readonly CutOutline[]): number {
  const { p } = file;
  const drawn = outlines.filter(({ points }) => points.length > 1);
  if (drawn.length === 0) return 0;
  const path = p.FPDFPageObj_CreateNewPath(drawn[0]!.points[0]!.x, drawn[0]!.points[0]!.y);
  if (!path) return 0;
  drawn.forEach(({ points, closed }, index) => {
    if (index > 0) p.FPDFPath_MoveTo(path, points[0]!.x, points[0]!.y);
    for (const { x, y } of points.slice(1)) p.FPDFPath_LineTo(path, x, y);
    if (closed) p.FPDFPath_Close(path);
  });
  return path;
}

/** The look a cut path keeps of the one it replaces: `at` holds 16 bytes of the reader's memory. */
function keepLook(file: ReaderFile, from: number, to: number, at: number, stroke: boolean): void {
  const { p } = file;
  const read = stroke ? p.FPDFPageObj_GetStrokeColor : p.FPDFPageObj_GetFillColor;
  const write = stroke ? p.FPDFPageObj_SetStrokeColor : p.FPDFPageObj_SetFillColor;
  if (read(from, at, at + 4, at + 8, at + 12)) {
    const [r, g, b, alpha] = [0, 4, 8, 12].map((offset) =>
      file.runtime.getValue(at + offset, 'i32'),
    );
    write(to, r!, g!, b!, alpha!);
  }
  if (!stroke) return;
  // Its width carried onto the page by its matrix's scale, as its points are.
  const placed = matrixOf(file, from, at);
  const scale = placed ? Math.sqrt(Math.abs(placed[0] * placed[3] - placed[1] * placed[2])) : 1;
  if (p.FPDFPageObj_GetStrokeWidth(from, at))
    p.FPDFPageObj_SetStrokeWidth(to, file.runtime.getValue(at, 'float') * scale);
  p.FPDFPageObj_SetLineCap(to, p.FPDFPageObj_GetLineCap(from));
  p.FPDFPageObj_SetLineJoin(to, p.FPDFPageObj_GetLineJoin(from));
  keepDashes(file, from, to, scale);
}

/** A dashed line's pattern and phase kept, scaled onto the page as its width is. */
function keepDashes(file: ReaderFile, from: number, to: number, scale: number): void {
  const { p } = file;
  const count = Math.min(p.FPDFPageObj_GetDashCount(from), DASHES_MOST);
  if (count <= 0) return;
  const dashes = file.alloc(count * 4 + 4);
  const phaseAt = dashes + count * 4;
  try {
    if (!p.FPDFPageObj_GetDashArray(from, dashes, count)) return;
    const phase = p.FPDFPageObj_GetDashPhase(from, phaseAt)
      ? file.runtime.getValue(phaseAt, 'float') * scale
      : 0;
    for (let step = 0; step < count; step += 1)
      file.runtime.setValue(
        dashes + step * 4,
        file.runtime.getValue(dashes + step * 4, 'float') * scale,
        'float',
      );
    p.FPDFPageObj_SetDashArray(to, dashes, count, phase);
  } finally {
    file.free(dashes);
  }
}

/**
 * Cuts every path drawn on `page` that passes under `boxes`, in place; answers how many were cut, or null where one
 * could not be drawn again.
 */
export function cutShapes(file: ReaderFile, page: number, boxes: readonly Box[]): number | null {
  const { p } = file;
  const at = file.alloc(24);
  let cut = 0;
  try {
    for (let index = p.FPDFPage_CountObjects(page) - 1; index >= 0; index -= 1) {
      const object = p.FPDFPage_GetObject(page, index);
      if (!object || p.FPDFPageObj_GetType(object) !== OBJECT_PATH) continue;
      const outlines = outlinesOf(file, object, at);
      if (!RedactionCut.touches(outlines, boxes)) continue;
      if (!p.FPDFPath_GetDrawMode(object, at, at + 4)) return null;
      const fillRule = file.runtime.getValue(at, 'i32');
      const stroked = file.runtime.getValue(at + 4, 'i32') !== 0;
      const fill = fillRule !== 0 ? pathOf(file, RedactionCut.fills(outlines, boxes)) : 0;
      const stroke = stroked ? pathOf(file, RedactionCut.strokes(outlines, boxes)) : 0;
      let place = index;
      for (const [made, isStroke] of [
        [fill, false],
        [stroke, true],
      ] as const) {
        if (!made) continue;
        keepLook(file, object, made, at, isStroke);
        p.FPDFPath_SetDrawMode(made, isStroke ? 0 : fillRule, isStroke);
        if (!p.FPDFPage_InsertObjectAtIndex(page, made, place)) return null;
        place += 1;
      }
      if (!p.FPDFPage_RemoveObject(page, object)) return null;
      p.FPDFPageObj_Destroy(object);
      cut += 1;
    }
    return cut;
  } finally {
    file.free(at);
  }
}
