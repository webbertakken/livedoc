// A fragment of a page's text (docs/specs/035-pdf-documents/editing-text.md "Text boxes"): one text object the page
// draws visibly, as the engine reads it, measured in its own direction's frame so that text at an angle groups as
// upright text does. The frame is page space turned back by the fragment's angle about the page's origin. Pure:
// numbers and text only.
import type { PagePoint } from './engine-contract';
import { cosSinOf } from './turn-geometry';

/** A fragment as the engine reads it, in page space. */
export type TextFragmentRead = {
  /** Its index in the page's list of objects: what an edit later replaces. */
  readonly at: number;
  readonly text: string;
  /** The four corners of its glyphs' box along its direction, `x, y` each, in page space. */
  readonly quad: readonly number[];
  /** Where its first glyph's baseline starts. */
  readonly origin: PagePoint;
  /** Its direction, degrees anticlockwise from the page's x axis. */
  readonly angle: number;
  /** Its font size carried onto the page, in points. */
  readonly size: number;
  /** Its font's base name; empty where it has none. */
  readonly font: string;
  /** The marked content it is drawn in, or -1. */
  readonly mcid: number;
  /** False where its font maps none of its glyphs to characters. */
  readonly readable: boolean;
  /** Whether the reader reads a space before it, as it reads a page's words: what joins it to the one before. */
  readonly spaced: boolean;
};

export type TextFragment = Omit<TextFragmentRead, 'quad' | 'origin' | 'angle'> & {
  /** Its direction, rounded to `ANGLE_STEP_DEGREES`: fragments group with those of the same. */
  readonly angle: number;
  /** `[left, bottom, right, top]` in its direction's frame. */
  readonly rect: readonly [number, number, number, number];
  /** Its baseline's height in its direction's frame. */
  readonly baseline: number;
};

// (default) Directions this close are one; a producer's rounding of a turned matrix, no more. Safe range 0.1 to 2.
const ANGLE_STEP_DEGREES = 0.5;

const rounded = (value: number): number => Math.round(value * 1e4) / 1e4;

/** Page space into the frame of a direction `angle`: the point turned back by it about the origin. */
export function intoFrame({ x, y }: PagePoint, angle: number): PagePoint {
  const [cos, sin] = cosSinOf(angle);
  return { x: rounded(x * cos + y * sin), y: rounded(-x * sin + y * cos) };
}

/** A direction's frame back onto the page. */
export function outOfFrame({ x, y }: PagePoint, angle: number): PagePoint {
  const [cos, sin] = cosSinOf(angle);
  return { x: rounded(x * cos - y * sin), y: rounded(x * sin + y * cos) };
}

export const TextFragment = {
  /** A fragment measured in its direction's frame. */
  of: ({ quad, origin, angle, ...rest }: TextFragmentRead): TextFragment => {
    const whole = ((angle % 360) + 360) % 360;
    const step = (Math.round(whole / ANGLE_STEP_DEGREES) * ANGLE_STEP_DEGREES) % 360;
    const xs: number[] = [];
    const ys: number[] = [];
    for (let at = 0; at + 1 < quad.length; at += 2) {
      const point = intoFrame({ x: quad[at]!, y: quad[at + 1]! }, step);
      xs.push(point.x);
      ys.push(point.y);
    }
    return {
      ...rest,
      angle: step,
      rect: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
      baseline: intoFrame(origin, step).y,
    };
  },
} as const;
