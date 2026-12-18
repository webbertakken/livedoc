'use client';

// The Link tool over a page (docs/specs/035-pdf-documents/objects.md "Links": The Link tool): every link of the page
// shows its rectangle, dashed; a drag from where no link is draws a new one, shown as it goes, and a press alone draws
// one of PDF_LINK_NEW_WIDTH_PT by PDF_LINK_NEW_HEIGHT_PT from the press, as the page shows; let go, it is handed on
// with its place on screen, for the link editor to open beside. A press on a link, LiveDoc's or the file's, opens its
// editor, a drag on one moves it, and the selected one's handles resize it (PdfLinkControl.tsx); a link of the file
// the reader names no annotation for is shown, never changed; a locked one is selected, never moved.
import { useRef, useState, type PointerEvent } from 'react';
import {
  AddedLink,
  PageView,
  PDF_DRAG_SLOP_PX,
  PDF_LINK_NEW_HEIGHT_PT,
  PDF_LINK_NEW_WIDTH_PT,
  type LinkTarget,
  type ObjectBounds,
  type PageLink,
  type PageMatrix,
  type PagePoint,
} from '@livedoc/pdf-documents';
import type { Box } from '@/lib/office/popup-place';
import type { PdfAddedLink } from '@/lib/pdf-document/usePdfLinkEdits';
import type { PdfLinkPlaced } from '@/lib/pdf-document/usePdfLinkTool';
import { carried, keyOf, lockedOf, type PdfLinkPressed } from '@/lib/pdf-document/pdf-link-changes';
import { pageRectOf, viewBoxOf, type ViewBox } from '@/lib/pdf-document/pdf-link-place';
import { pageBoxOf } from '@/lib/pdf-document/pdf-typed';
import { PdfLinkControl } from './PdfLinkControl';
import { linkBox, percentStyle } from './PdfPageLinks';

/** The drag so far: where it started on screen, and its corners in view space. */
type Drawing = {
  readonly start: { x: number; y: number };
  readonly from: PagePoint;
  readonly to: PagePoint;
  readonly dragged: boolean;
};

const OUTLINE = 'absolute rounded-control border border-dashed border-(--office-focus)';

export function PdfPageLinkTool({
  matrix,
  width,
  height,
  fileLinks,
  added,
  nameOf,
  onDraw,
  onEdit,
  selected = null,
  onPlace,
  onRemove,
}: {
  // Page space to view space, as the picture under it was drawn.
  matrix: PageMatrix;
  // The page as it shows, in points: the view space's size.
  width: number;
  height: number;
  fileLinks: readonly PageLink[];
  added: readonly PdfAddedLink[];
  nameOf: (target: LinkTarget) => string;
  // A rectangle drawn, in page space, and where it shows.
  onDraw: (rect: ObjectBounds, anchor: Box) => void;
  // A press on a link, and where it shows.
  onEdit: (pressed: PdfLinkPressed, anchor: Box) => void;
  // The selected link's key on this page, which shows its handles; null for none.
  selected?: string | null;
  // A link moved or resized, its rectangle in page space.
  onPlace: (pressed: PdfLinkPressed, rect: ObjectBounds, change: PdfLinkPlaced) => void;
  onRemove: (pressed: PdfLinkPressed) => void;
}) {
  const [drawing, setDrawing] = useState<Drawing | null>(null);
  const layer = useRef<HTMLDivElement>(null);
  const shownSize = { width, height };
  // A point of the window as the page shows it, and points a pixel, read from the layer as it lies now.
  const pointAt = (client: { clientX: number; clientY: number }): PagePoint =>
    layer.current ? viewOf(layer.current, client) : { x: 0, y: 0 };
  const pointsPerPixel = () => width / (layer.current?.getBoundingClientRect().width || width);

  const control = (pressed: PdfLinkPressed, data: Record<string, string>) => {
    const key = keyOf(pressed);
    return (
      <PdfLinkControl
        key={key}
        box={viewBoxOf(matrix, pressed.link.rect)}
        shown={shownSize}
        name={nameOf(pressed.link.target)}
        data={data}
        selected={selected === key}
        movable={carried(pressed) && !lockedOf(pressed)}
        locked={lockedOf(pressed)}
        pointAt={pointAt}
        pointsPerPixel={pointsPerPixel}
        onEdit={(anchor) => onEdit(pressed, anchor)}
        onPlace={(box: ViewBox, change) => {
          const rect = pageRectOf(matrix, box);
          if (rect) onPlace(pressed, rect, change);
        }}
        onRemove={() => onRemove(pressed)}
      />
    );
  };

  function viewOf(element: Element, client: { clientX: number; clientY: number }): PagePoint {
    const rect = element.getBoundingClientRect();
    return {
      x: ((client.clientX - rect.left) / rect.width) * width,
      y: ((client.clientY - rect.top) / rect.height) * height,
    };
  }

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const at = viewOf(event.currentTarget, event);
    setDrawing({ start: { x: event.clientX, y: event.clientY }, from: at, to: at, dragged: false });
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!drawing) return;
    const dragged =
      drawing.dragged ||
      Math.hypot(event.clientX - drawing.start.x, event.clientY - drawing.start.y) >=
        PDF_DRAG_SLOP_PX;
    setDrawing({ ...drawing, to: viewOf(event.currentTarget, event), dragged });
  };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (!drawing) return;
    setDrawing(null);
    const { from } = drawing;
    const to = drawing.dragged
      ? viewOf(event.currentTarget, event)
      : { x: from.x + PDF_LINK_NEW_WIDTH_PT, y: from.y + PDF_LINK_NEW_HEIGHT_PT };
    const [a, b] = [PageView.toPage(matrix, from), PageView.toPage(matrix, to)];
    const rect = a && b ? AddedLink.drawn(a, b, pageBoxOf(matrix, { width, height })) : null;
    if (!rect) return;
    const layer = event.currentTarget.getBoundingClientRect();
    const box = linkBox(matrix, rect, width, height);
    onDraw(rect, {
      left: layer.left + (box.left / 100) * layer.width,
      top: layer.top + (box.top / 100) * layer.height,
      bottom: layer.top + ((box.top + box.height) / 100) * layer.height,
    });
  };

  const shown = drawing?.dragged ? drawing : null;
  return (
    <div
      ref={layer}
      data-pdf-link-tool=""
      className="pointer-events-auto absolute inset-0 cursor-crosshair touch-none"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => setDrawing(null)}
    >
      {fileLinks.map((link, at) => {
        const { id } = link;
        // A link the reader names no annotation for is shown, and a press on it draws nothing.
        if (id === null)
          return (
            <div
              key={`f${at}`}
              aria-hidden="true"
              data-pdf-file-link-outline=""
              className={`${OUTLINE} cursor-default opacity-60`}
              style={percentStyle(linkBox(matrix, link.rect, width, height))}
              onPointerDown={(event) => event.stopPropagation()}
            />
          );
        return control({ kind: 'file', link: { ...link, id } }, { 'data-pdf-file-link': id });
      })}
      {added.map((link) => control({ kind: 'added', link }, { 'data-pdf-added-link': link.name }))}
      {shown ? (
        <svg
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="none"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full"
        >
          <rect
            data-pdf-link-drawing=""
            x={Math.min(shown.from.x, shown.to.x)}
            y={Math.min(shown.from.y, shown.to.y)}
            width={Math.abs(shown.to.x - shown.from.x)}
            height={Math.abs(shown.to.y - shown.from.y)}
            fill="none"
            vectorEffect="non-scaling-stroke"
            strokeWidth={1.5}
            strokeDasharray="4 3"
            className="stroke-(--office-focus)"
          />
        </svg>
      ) : null}
    </div>
  );
}
