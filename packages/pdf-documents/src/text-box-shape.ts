// What a text box keeps as it reflows (docs/specs/035-pdf-documents/editing-text.md "Typing": what is measured): its
// width, its leading, its first-line indent and its alignment, measured from its lines' fragments in its direction's
// frame. Pure: numbers only.
import { PDF_TEXT_EDGE_SLACK_EM } from './text-boxes';
import type { TextFragment } from './text-fragment';

export type BoxAlign = 'left' | 'centre' | 'right' | 'justified';

export type TextBoxShape = {
  /** Its direction, degrees anticlockwise: the frame everything else is in. */
  readonly angle: number;
  /** Where its lines start, but for the first line's indent. */
  readonly left: number;
  readonly width: number;
  /** How far in the first line starts, from `left`. */
  readonly indent: number;
  readonly firstBaseline: number;
  /** How far each line sits below the last. */
  readonly leading: number;
  readonly align: BoxAlign;
  /** Its largest size: an empty line's. */
  readonly size: number;
};

/** (default) One line's leading, as a share of its size: the usual set solid plus a fifth. */
export const PDF_TEXT_SINGLE_LEADING = 1.2;

type Measured = { left: number; right: number; baseline: number; size: number };

const middle = (values: readonly number[]): number => {
  const sorted = values.toSorted((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)]!;
};

function measured(line: readonly TextFragment[]): Measured {
  return {
    left: Math.min(...line.map((fragment) => fragment.rect[0])),
    right: Math.max(...line.map((fragment) => fragment.rect[2])),
    baseline: line[0]!.baseline,
    size: Math.max(...line.map((fragment) => fragment.size)),
  };
}

function alignOf(lines: readonly Measured[], left: number, right: number, slack: number): BoxAlign {
  if (lines.length < 2) return 'left';
  const near = (a: number, b: number) => Math.abs(a - b) <= slack;
  const centre = (left + right) / 2;
  const lefts = lines.every((line) => near(line.left, left));
  // Two lines are left as often as justified: only a third tells them apart.
  if (lefts && lines.length > 2 && lines.slice(0, -1).every((line) => near(line.right, right)))
    return 'justified';
  if (lefts) return 'left';
  if (lines.every((line) => near(line.right, right))) return 'right';
  if (lines.every((line) => near((line.left + line.right) / 2, centre))) return 'centre';
  return 'left';
}

export const TextBoxShape = {
  /** A box's shape from its lines' fragments, each line in reading order, all at `angle`. */
  of: (lines: readonly (readonly TextFragment[])[], angle: number): TextBoxShape => {
    const measures = lines.filter((line) => line.length > 0).map(measured);
    const size = Math.max(...measures.map((line) => line.size));
    const slack = PDF_TEXT_EDGE_SLACK_EM * size;
    const rest = measures.length > 1 ? measures.slice(1) : measures;
    const left = Math.min(...rest.map((line) => line.left));
    const right = Math.max(...measures.map((line) => line.right));
    const first = measures[0]!;
    const steps = measures.slice(1).map((line, at) => measures[at]!.baseline - line.baseline);
    const indent = first.left - left > slack ? first.left - left : 0;
    // The first line measured from where its indent starts, so an indented paragraph aligns as its other lines.
    const aligned = [{ ...first, left: first.left - indent }, ...measures.slice(1)];
    return {
      angle,
      left: Math.min(left, first.left),
      width: right - Math.min(left, first.left),
      indent,
      firstBaseline: first.baseline,
      leading: steps.length > 0 ? middle(steps) : size * PDF_TEXT_SINGLE_LEADING,
      size,
      align: alignOf(aligned, Math.min(left, first.left), right, slack),
    };
  },
} as const;
