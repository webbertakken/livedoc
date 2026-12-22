// A mark tool's look (docs/specs/035-pdf-documents/marks.md "Making a mark": The tool's look is remembered, A tool's
// line): what a new mark of its kind takes.
import type { LineEnd, LineStyle, TextMarkLook } from '@livedoc/pdf-documents';

/** A tool's line: its width in points, its style (Solid held as none, as a mark holds it) and a shape's fill. */
export type ToolLine = {
  readonly width?: number;
  readonly lineStyle?: Exclude<LineStyle, 'solid'>;
  readonly fill?: string;
};

/**
 * What else a tool keeps: a Line's, an Arrow's or Connected lines' last end (its kind's own held as none), and a Text's
 * or a Callout's font (Helvetica held as none) and size in points.
 */
export type ToolParts = {
  readonly lineEnd?: LineEnd;
  readonly font?: string;
  readonly size?: number;
};

/** A tool's look: its colour and opacity, for a kind with a line that line, and its other parts. */
export type ToolLook = TextMarkLook & ToolLine & ToolParts;
