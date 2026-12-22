'use client';

// What a page draws by pointer with a mark tool in hand that is not a text tool (docs/specs/035-pdf-documents/marks.md
// "Making a mark"): the Drawing's strokes, the shape tools' lines and shapes and the corner tools' corners, each shown as it is drawn, in its
// tool's look, and handed over once let go; and the Stamp tool's press ("Stamps").
import type { PointerEvent } from 'react';
import type {
  BoxShape,
  LineShape,
  MarkShape,
  PagePoint,
  PageReading,
} from '@livedoc/pdf-documents';
import type { PdfPageInk } from './usePdfMarkTools';
import { screenBoxOf } from './pdf-shape';
import { usePdfPageInk } from './usePdfPageInk';
import { usePdfPagePoly } from './usePdfPagePoly';
import { usePdfPageShape, type PdfPageShaping } from './usePdfPageShape';
import { usePdfPageSnap } from './usePdfPageSnap';
import { usePdfPageStamp } from './usePdfPageStamp';
import type { PdfPageStamping } from './usePdfStampTool';

/** A shape drawn so far, in its tool's line style, and a Rectangle's or an Ellipse's fill (marks.md "A tool's line"). */
export function draftLook(shape: LineShape | BoxShape, shaping: PdfPageShaping): MarkShape {
  return {
    ...shape,
    ...(shaping.lineStyle ? { lineStyle: shaping.lineStyle } : {}),
    ...('rect' in shape && shaping.fill ? { fill: shaping.fill } : {}),
  };
}

/** The mark being drawn, in its tool's look. */
export type PdfPageDraft = { shape: MarkShape; colour: string; opacity: number };

export function usePdfPageDraft({
  index,
  ink,
  shaping,
  stamping,
  pointAt,
  reading,
  box,
  snapReach,
}: {
  index: number;
  // The Drawing tool's look and where its strokes go; null while another tool is in hand.
  ink: PdfPageInk | null;
  // A shape tool's kind and look and where its marks go; null while another tool is in hand.
  shaping: PdfPageShaping | null;
  // Where the Stamp tool's presses go; null while another tool is in hand.
  stamping: PdfPageStamping | null;
  // A pointer's place on the page as the file has it; null before the page is drawn.
  pointAt: (client: { x: number; y: number }) => PagePoint | null;
  // The page as it reads, its box in page space; null before the page is drawn.
  reading: () => PageReading | null;
  // The page's box on screen; null before it is laid out.
  box: HTMLElement | null;
  // PDF_SNAP_PX in the page's points.
  snapReach: number;
}) {
  const inking = usePdfPageInk({ index, ink, pointAt });
  const snapping = usePdfPageSnap({
    index,
    rulesOf: shaping?.rulesOf ?? null,
    reading,
    reach: snapReach,
  });
  const shape = usePdfPageShape({
    index,
    shaping,
    pointAt,
    screenBox: () => screenBoxOf(box),
    reading,
    snap: snapping.to,
  });
  const poly = usePdfPagePoly({ index, shaping, pointAt, snap: snapping.to });
  const stamp = usePdfPageStamp({ index, stamping, pointAt, reading });
  const drawn = shape.draft ?? poly.draft;
  const draft: PdfPageDraft | null =
    ink && inking.stroke.length > 0
      ? {
          shape: {
            kind: 'drawing',
            strokes: [inking.stroke],
            width: ink.width,
            ...(ink.lineStyle ? { lineStyle: ink.lineStyle } : {}),
          },
          colour: ink.colour,
          opacity: ink.opacity,
        }
      : shaping && drawn
        ? {
            shape: 'corners' in drawn ? drawn : draftLook(drawn, shaping),
            colour: shaping.colour,
            opacity: shaping.opacity,
          }
        : null;
  return {
    draft,
    // The page's own lines what is drawn is snapped to now.
    snapped: snapping.lines,
    // Whether a press on the page is the Drawing's, a shape or corner tool's or the Stamp tool's.
    active: inking.active || shape.active || poly.active || stamp.active,
    // Each true where the pointer was the tool's.
    down: (event: PointerEvent<HTMLElement>) =>
      inking.down(event) || shape.down(event) || poly.down(event) || stamp.down(event),
    move: (event: PointerEvent<HTMLElement>) =>
      inking.move(event) || shape.move(event) || poly.move(event),
    up: (event: PointerEvent<HTMLElement>, made: boolean) => {
      snapping.done();
      return inking.up(event, made) || shape.up(event, made) || poly.active;
    },
    // Presses in a row: a double press ends a corner tool's shape; true where a corner tool is in hand.
    presses: poly.presses,
  };
}
