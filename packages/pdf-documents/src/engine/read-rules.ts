// A page's lines and boxes (docs/specs/035-pdf-documents/fields.md "The page's lines and boxes"): every path the
// page's content draws, its forms' too, read as straight segments carried onto the page. A rectangle drawn as one is a
// box, or a line along its middle where it is a thin filled rule; any other level or upright segment long enough is a
// line; a closed run of curves alone, round within PDF_RULE_CIRCLE_SLACK, a circle. Other curves, slanted segments and
// clipping paths are none of them; nothing of the page is drawn to read them.
import type { PageMatrix } from '../engine-contract';
import {
  PDF_MAX_TREE_DEPTH,
  PDF_PAGE_RULES_MAX,
  PDF_RULE_CIRCLE_SLACK,
  PDF_RULE_MIN_PT,
  PDF_RULE_THICK_PT,
} from '../limits';
import type { Box, Segment } from '../mark';
import type { PageRules } from '../page-rules';
import { compose, IDENTITY, matrixOf } from './object-matrix';
import type { ReaderFile } from './reader-file';

// FPDF_PAGEOBJ_PATH and FPDF_PAGEOBJ_FORM.
const OBJECT_PATH = 2;
const OBJECT_FORM = 5;
// FPDF_SEGMENT_LINETO, FPDF_SEGMENT_BEZIERTO and FPDF_SEGMENT_MOVETO.
const SEGMENT_LINE = 0;
const SEGMENT_MOVE = 2;
// How far from level or upright, in points, a segment may lean and still be one: a float's rounding, no more.
const LEAN_PT = 0.01;

type Point = readonly [number, number];

/** One run of a path from a move: its points in page points, whether each step to a point was part of a curve, and
 *  whether it was closed back to its start. */
type Subpath = { points: Point[]; curved: boolean[]; closed: boolean };

const near = (a: number, b: number): boolean => Math.abs(a - b) <= LEAN_PT;
const same = (a: Point, b: Point): boolean => near(a[0], b[0]) && near(a[1], b[1]);

/** A level or upright segment long enough to be a line, else null. */
function lineOf(from: Point, to: Point): Segment | null {
  const level = near(from[1], to[1]);
  const upright = near(from[0], to[0]);
  if (!level && !upright) return null;
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  return length >= PDF_RULE_MIN_PT ? [from[0], from[1], to[0], to[1]] : null;
}

/** The level rectangle a closed straight run of four corners draws, else null. */
function rectangleOf(run: Subpath): Box | null {
  const corners =
    run.points.length === 5 && same(run.points[0]!, run.points[4]!)
      ? run.points.slice(0, 4)
      : run.points;
  if (run.curved.some(Boolean) || corners.length !== 4) return null;
  if (!run.closed && !same(run.points[0]!, run.points[run.points.length - 1]!)) return null;
  const sides = corners.every((point, at) => {
    const next = corners[(at + 1) % 4]!;
    return near(point[0], next[0]) !== near(point[1], next[1]);
  });
  if (!sides) return null;
  const xs = corners.map((point) => point[0]);
  const ys = corners.map((point) => point[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/**
 * The box around the circle a closed run of curves alone draws, else null: the ends of its curves as far apart across
 * as up, and each as far from their middle as half that, within PDF_RULE_CIRCLE_SLACK of it (fields.md "The page's
 * lines and boxes").
 */
function circleOf(run: Subpath): Box | null {
  const steps = run.points.length - 1;
  if (steps < 3 || steps % 3 !== 0 || !run.curved.slice(1).every(Boolean)) return null;
  if (!run.closed && !same(run.points[0]!, run.points[steps]!)) return null;
  const ends = run.points.filter((_, at) => at % 3 === 0);
  const xs = ends.map((point) => point[0]);
  const ys = ends.map((point) => point[1]);
  const box: Box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  const half = (box[2] - box[0]) / 2;
  const slack = half * PDF_RULE_CIRCLE_SLACK;
  if (half <= 0 || Math.abs((box[3] - box[1]) / 2 - half) > slack) return null;
  const [x, y] = [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2];
  return ends.every((point) => Math.abs(Math.hypot(point[0] - x, point[1] - y) - half) <= slack)
    ? box
    : null;
}

type Found = { lines: Segment[]; boxes: Box[]; circles: Box[] };

/** What one run of a path adds: a box, a thin filled rule's line, a circle, or its own lines. */
function rulesOf(run: Subpath, filled: boolean): Found {
  const circle = circleOf(run);
  if (circle) return { lines: [], boxes: [], circles: [circle] };
  const rect = rectangleOf(run);
  if (rect) {
    const [left, bottom, right, top] = rect;
    const wide = right - left;
    const high = top - bottom;
    if (wide > PDF_RULE_THICK_PT && high > PDF_RULE_THICK_PT)
      return { lines: [], boxes: [rect], circles: [] };
    if (filled && Math.max(wide, high) >= PDF_RULE_MIN_PT) {
      const middle: Segment =
        wide >= high
          ? [left, (bottom + top) / 2, right, (bottom + top) / 2]
          : [(left + right) / 2, bottom, (left + right) / 2, top];
      return { lines: [middle], boxes: [], circles: [] };
    }
  }
  const lines: Segment[] = [];
  const steps = run.closed ? [...run.points, run.points[0]!] : run.points;
  for (let at = 1; at < steps.length; at += 1) {
    const line = run.curved[at] ? null : lineOf(steps[at - 1]!, steps[at]!);
    if (line) lines.push(line);
  }
  return { lines, boxes: [], circles: [] };
}

/** A path's runs, each point carried onto the page by `placed`; none where the reader gives no segment. */
function runsOf(file: ReaderFile, path: number, placed: PageMatrix, point: number): Subpath[] {
  const { p } = file;
  const [a, b, c, d, e, f] = placed;
  const runs: Subpath[] = [];
  let run: Subpath | null = null;
  const count = Math.max(p.FPDFPath_CountSegments(path), 0);
  for (let at = 0; at < count; at += 1) {
    const segment = p.FPDFPath_GetPathSegment(path, at);
    if (!segment || !p.FPDFPathSegment_GetPoint(segment, point, point + 4)) continue;
    const x = file.held(file.runtime.getValue(point, 'float'));
    const y = file.held(file.runtime.getValue(point + 4, 'float'));
    const onPage: Point = [file.held(a * x + c * y + e), file.held(b * x + d * y + f)];
    const type = p.FPDFPathSegment_GetType(segment);
    if (type === SEGMENT_MOVE || !run) {
      run = { points: [onPage], curved: [false], closed: false };
      runs.push(run);
    } else {
      run.points.push(onPage);
      run.curved.push(type !== SEGMENT_LINE);
    }
    if (p.FPDFPathSegment_GetClose(segment)) run.closed = true;
  }
  return runs;
}

/**
 * The page's lines, boxes and circles in the order drawn, at most `most` of them all, the rest cut and counted. Null where
 * there is no such page.
 */
export function readPageRules(
  file: ReaderFile,
  index: number,
  most: number = PDF_PAGE_RULES_MAX,
): PageRules | null {
  const { p } = file;
  return file.withPage(index, (page) => {
    const lines: Segment[] = [];
    const boxes: Box[] = [];
    const circles: Box[] = [];
    let cut = false;
    const matrix = file.alloc(24);
    const point = file.alloc(8);
    const mode = file.alloc(8);
    const keep = (found: Found) => {
      const into: readonly (readonly [readonly unknown[], unknown[]])[] = [
        [found.boxes, boxes],
        [found.circles, circles],
        [found.lines, lines],
      ];
      for (const [each, list] of into)
        for (const one of each) {
          if (lines.length + boxes.length + circles.length === most) return void (cut = true);
          list.push(one);
        }
    };
    const visit = (object: number, outer: PageMatrix, depth: number): void => {
      if (cut) return;
      const type = p.FPDFPageObj_GetType(object);
      if (type !== OBJECT_PATH && (type !== OBJECT_FORM || depth >= PDF_MAX_TREE_DEPTH)) return;
      const own = matrixOf(file, object, matrix);
      if (!own) return;
      const placed = compose(own, outer);
      if (type === OBJECT_FORM) {
        const count = p.FPDFFormObj_CountObjects(object);
        for (let at = 0; at < count; at += 1)
          visit(p.FPDFFormObj_GetObject(object, at), placed, depth + 1);
        return;
      }
      file.heap.fill(0, mode, mode + 8);
      if (!p.FPDFPath_GetDrawMode(object, mode, mode + 4)) return;
      const filled = file.runtime.getValue(mode, 'i32') !== 0;
      const stroked = file.runtime.getValue(mode + 4, 'i32') !== 0;
      // A path neither filled nor stroked only clips.
      if (!filled && !stroked) return;
      for (const run of runsOf(file, object, placed, point)) keep(rulesOf(run, filled));
    };
    try {
      const count = p.FPDFPage_CountObjects(page);
      for (let at = 0; at < count; at += 1) visit(p.FPDFPage_GetObject(page, at), IDENTITY, 0);
    } finally {
      file.free(matrix);
      file.free(point);
      file.free(mode);
    }
    if (cut) file.clamped('list');
    return { lines, boxes, circles, cut };
  });
}
