'use client';

// A line or shape dragged on one page with a shape tool in hand (docs/specs/035-pdf-documents/marks.md "Making a
// mark"): from where the press lands to where the pointer is, held to the page and, with ⇧, square for a box; shown
// as it is dragged and handed over once let go. A second pointer, or a cancel, lets it go unmade.
import { useRef, useState, type PointerEvent } from 'react';
import type {
  BoxShape,
  LineShape,
  LineStyle,
  PagePoint,
  PageReading,
} from '@livedoc/pdf-documents';
import { dragShape, isBox, shapeOf, type ScreenBox, type ToolShape } from './pdf-shape';
import { isPolyTool, type ShapeToolKind } from './pdf-shape-pick';
import type { PdfRulesOf } from './usePdfPageRules';
import type { SnapTo } from './usePdfPageSnap';
import type { PdfPolyShaping } from './usePdfPolyTool';

const unsnapped: SnapTo = (at) => at;

/** What a page draws a line or shape with, while a shape tool is in hand. */
export type PdfPageShaping = {
  readonly kind: ShapeToolKind;
  readonly colour: string;
  readonly opacity: number;
  readonly width: number;
  readonly lineStyle?: Exclude<LineStyle, 'solid'>;
  // A Rectangle's, an Ellipse's, a Polygon's or a Cloud's fill; none where absent.
  readonly fill?: string;
  // `shape` null for a press: nothing to make; `from` where the press landed, on `page`, the page as it reads.
  readonly onShape: (
    index: number,
    shape: ToolShape | null,
    from: PagePoint,
    page: PageReading | null,
  ) => void;
  // A corner tool's shape in the making (usePdfPolyTool); absent for a tool made by a drag.
  readonly poly?: PdfPolyShaping;
  // The page's own lines, which what is drawn snaps to; absent for a box that is no mark (a certificate's place).
  readonly rulesOf?: PdfRulesOf;
};

type Client = { x: number; y: number };

export function usePdfPageShape({
  index,
  shaping,
  pointAt,
  screenBox,
  reading = () => null,
  snap = unsnapped,
}: {
  index: number;
  // The shape tool's kind, look and where its marks go; null while another tool is in hand.
  shaping: PdfPageShaping | null;
  // A pointer's place on the page as the file has it; null before the page is drawn.
  pointAt: (client: Client) => PagePoint | null;
  // The page's box on screen; null before it is laid out.
  screenBox: () => ScreenBox | null;
  // The page as it reads; null before the page is drawn.
  reading?: () => PageReading | null;
  // Snaps a point of what is drawn to the page's own lines.
  snap?: SnapTo;
}) {
  // A corner tool is no drag: its presses are usePdfPagePoly's.
  const kind = shaping && !isPolyTool(shaping.kind) ? shaping.kind : null;
  const [draft, setDraft] = useState<LineShape | BoxShape | null>(null);
  // The pointer dragging, where it was pressed, and the shape so far, read as events arrive between renders.
  const dragging = useRef<{
    pointer: number;
    from: Client;
    start: PagePoint;
    shape: LineShape | BoxShape | null;
  } | null>(null);

  const letGo = () => {
    dragging.current = null;
    setDraft(null);
  };

  /** A press: a drag begun where it lands; true where the press is a shape tool's. */
  const down = (event: PointerEvent<HTMLElement>): boolean => {
    if (!kind) return false;
    // A second pointer at once is no drag: the first is let go.
    if (dragging.current) {
      letGo();
      return true;
    }
    const from = { x: event.clientX, y: event.clientY };
    const pressed = event.button === 0 ? pointAt(from) : null;
    if (!pressed) return true;
    const start = snap(pressed, event);
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    dragging.current = { pointer: event.pointerId, from, start, shape: null };
    return true;
  };

  const move = (event: PointerEvent<HTMLElement>): boolean => {
    const now = dragging.current;
    const box = now && kind ? screenBox() : null;
    if (!now || !shaping || !kind || now.pointer !== event.pointerId || !box) return kind !== null;
    const client = { x: event.clientX, y: event.clientY };
    const at = pointAt(dragShape(kind, now.from, client, box, event.shiftKey));
    // A box kept square is no longer square once a side of it snaps.
    const to = at && !(event.shiftKey && isBox(kind)) ? snap(at, event) : at;
    now.shape = to ? shapeOf(kind, now.start, to, shaping.width) : null;
    setDraft(now.shape);
    return true;
  };

  /** The drag let go: handed over to be made, or, `made` false, let go. */
  const up = (event: PointerEvent<HTMLElement>, made: boolean): boolean => {
    const now = dragging.current;
    if (!now || now.pointer !== event.pointerId) return kind !== null;
    letGo();
    if (made && shaping) shaping.onShape(index, now.shape, now.start, reading());
    return true;
  };

  return { draft, active: kind !== null, down, move, up };
}
