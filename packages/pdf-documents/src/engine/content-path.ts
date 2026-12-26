// A path as a content stream builds it (ISO 32000-1, 8.5.2): its subpaths as written, so each is written again exactly
// where nothing of it changes, and followed in straight runs where it is cut. Pure.
import type { PageMatrix } from '../engine-contract';
import type { CutOutline, CutPoint } from '../redaction-cut';
import { PageView } from '../page-view';
import { written } from './content-operations';

type Segment =
  | { readonly kind: 'line'; readonly to: CutPoint }
  | { readonly kind: 'curve'; readonly b: CutPoint; readonly c: CutPoint; readonly to: CutPoint };

export type SubPath = {
  readonly start: CutPoint;
  readonly segments: Segment[];
  closed: boolean;
};

/** The operators that build a path. */
export const PATH_WORDS: ReadonlySet<string> = new Set(['m', 'l', 'c', 'v', 'y', 're', 'h']);
/** Operands each takes. */
export const PATH_OPERANDS: Readonly<Record<string, number>> = {
  m: 2,
  l: 2,
  c: 6,
  v: 4,
  y: 4,
  re: 4,
  h: 0,
};
/** Straight runs a curve is followed in, at the least and the most, and how long one is, in points. */
const CURVE_STEPS = 12;
const CURVE_STEPS_MOST = 256;
const CURVE_RUN = 2;

const apart = (a: CutPoint, b: CutPoint): number => Math.hypot(a.x - b.x, a.y - b.y);

/** How many runs follow a curve: no longer than the way round by its control points. */
const stepsOf = (a: CutPoint, b: CutPoint, c: CutPoint, d: CutPoint): number => {
  const steps = Math.ceil((apart(a, b) + apart(b, c) + apart(c, d)) / CURVE_RUN);
  return Math.min(Math.max(steps, CURVE_STEPS), CURVE_STEPS_MOST) || CURVE_STEPS;
};

/** A cubic Bézier from `a` through `b` and `c` to `d`, as points after `a`. */
const curve = (a: CutPoint, b: CutPoint, c: CutPoint, d: CutPoint): CutPoint[] => {
  const steps = stepsOf(a, b, c, d);
  return Array.from({ length: steps }, (_, step) => {
    const t = (step + 1) / steps;
    const u = 1 - t;
    const at = (p: (point: CutPoint) => number) =>
      u * u * u * p(a) + 3 * u * u * t * p(b) + 3 * u * t * t * p(c) + t * t * t * p(d);
    return { x: at((point) => point.x), y: at((point) => point.y) };
  });
};

/** Builds a path operator by operator. */
export class PathBuilder {
  readonly subpaths: SubPath[] = [];

  /** Takes one operator of `PATH_WORDS`; false where its operands are not what it takes, or it has no point to go from. */
  take(word: string, numbers: readonly number[]): boolean {
    if (numbers.length !== PATH_OPERANDS[word]) return false;
    const [x1, y1, x2, y2, x3, y3] = numbers as number[];
    if (word === 'm') {
      this.subpaths.push({ start: { x: x1!, y: y1! }, segments: [], closed: false });
      return true;
    }
    if (word === 're') {
      const [left, bottom, right, top] = [x1!, y1!, x1! + x2!, y1! + y2!];
      this.subpaths.push({
        start: { x: left, y: bottom },
        segments: [
          { kind: 'line', to: { x: right, y: bottom } },
          { kind: 'line', to: { x: right, y: top } },
          { kind: 'line', to: { x: left, y: top } },
        ],
        closed: true,
      });
      return true;
    }
    let last = this.subpaths.at(-1);
    if (!last) return false;
    if (word === 'h') {
      last.closed = true;
      return true;
    }
    // What goes on after a close starts where the closed one started.
    if (last.closed) {
      last = { start: last.start, segments: [], closed: false };
      this.subpaths.push(last);
    }
    const from = last.segments.at(-1)?.to ?? last.start;
    if (word === 'l') last.segments.push({ kind: 'line', to: { x: x1!, y: y1! } });
    else if (word === 'c')
      last.segments.push({
        kind: 'curve',
        b: { x: x1!, y: y1! },
        c: { x: x2!, y: y2! },
        to: { x: x3!, y: y3! },
      });
    else if (word === 'v')
      last.segments.push({
        kind: 'curve',
        b: from,
        c: { x: x1!, y: y1! },
        to: { x: x2!, y: y2! },
      });
    else
      last.segments.push({
        kind: 'curve',
        b: { x: x1!, y: y1! },
        c: { x: x2!, y: y2! },
        to: { x: x2!, y: y2! },
      });
    return true;
  }

  close(): void {
    const last = this.subpaths.at(-1);
    if (last) last.closed = true;
  }
}

/** A subpath under a matrix, its curves followed in straight runs. */
export function outlineOf(sub: SubPath, matrix: PageMatrix): CutOutline {
  const points = [PageView.toView(matrix, sub.start)];
  for (const segment of sub.segments) {
    const to = PageView.toView(matrix, segment.to);
    if (segment.kind === 'line') points.push(to);
    else
      points.push(
        ...curve(
          points.at(-1)!,
          PageView.toView(matrix, segment.b),
          PageView.toView(matrix, segment.c),
          to,
        ),
      );
  }
  return { points, closed: sub.closed };
}

const at = ({ x, y }: CutPoint): string => `${written(x)} ${written(y)}`;

/** A subpath as a content stream builds it. */
export const subPathWritten = ({ start, segments, closed }: SubPath): string =>
  [
    `${at(start)} m`,
    ...segments.map((segment) =>
      segment.kind === 'line'
        ? `${at(segment.to)} l`
        : `${at(segment.b)} ${at(segment.c)} ${at(segment.to)} c`,
    ),
    ...(closed ? ['h'] : []),
  ].join(' ');

/** An outline as a content stream builds it, carried back by the matrix that undoes the one it was read under. */
export const outlineWritten = ({ points, closed }: CutOutline, back: PageMatrix): string =>
  points
    .map((point, index) => `${at(PageView.toView(back, point))} ${index === 0 ? 'm' : 'l'}`)
    .concat(closed ? ['h'] : [])
    .join(' ');

/** A path as it was built, its outlines on the page, and the matrix that carries them back. */
export type BuiltPath = {
  readonly subpaths: readonly SubPath[];
  readonly outlines: readonly CutOutline[];
  readonly back: PageMatrix | null;
};
export type CutPath = { readonly text: string; readonly isCut: boolean };

/** A path written again, each outline `cutTo` answers for as what is left of it, every other as it was. */
export function cutPath(
  { subpaths, outlines, back }: BuiltPath,
  cutTo: (outline: CutOutline) => readonly CutOutline[] | null,
): CutPath {
  let isCut = false;
  const text = subpaths.map((sub, at) => {
    const left = cutTo(outlines[at]!);
    if (!left) return subPathWritten(sub);
    isCut = true;
    return back ? left.map((each) => outlineWritten(each, back)).join('\n') : '';
  });
  return { text: text.filter((each) => each !== '').join('\n'), isCut };
}
