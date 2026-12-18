'use client';

// The Link tool over a page (docs/specs/035-pdf-documents/objects.md "Links": The Link tool): every link of the page
// shows its rectangle, dashed; a drag from where no link is draws a new one, shown as it goes, and a press alone draws
// one of PDF_LINK_NEW_WIDTH_PT by PDF_LINK_NEW_HEIGHT_PT from the press, as the page shows; let go, it is handed on
// with its place on screen, for the link editor to open beside. A press on a link, LiveDoc's or the file's, opens its
// editor; a link of the file the reader names no annotation for is shown, never changed.
import { useState, type PointerEvent } from 'react';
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
import type { PdfLinkPressed } from '@/lib/pdf-document/usePdfLinkTool';
import { pageBoxOf } from '@/lib/pdf-document/pdf-typed';
import { Tooltip } from '@livedoc/ui';
import { linkBox, percentStyle } from './PdfPageLinks';

/** The drag so far: where it started on screen, and its corners in view space. */
type Drawing = {
  readonly start: { x: number; y: number };
  readonly from: PagePoint;
  readonly to: PagePoint;
  readonly dragged: boolean;
};

const OUTLINE = 'absolute rounded-control border border-dashed border-(--office-focus)';

/** A place on the page, as a box of the window: where the link editor opens beside. */
const anchorOf = (element: Element): Box => {
  const { left, top, bottom } = element.getBoundingClientRect();
  return { left, top, bottom };
};

/** A link as the Link tool shows it: a control over its rectangle, named for editing where it goes. */
function EditLink({
  box,
  name,
  data,
  onEdit,
}: {
  box: ReturnType<typeof linkBox>;
  // What the link is called as a reader meets it: "Link to page 2".
  name: string;
  data: Record<string, string>;
  onEdit: (anchor: Box) => void;
}) {
  const label = `Edit ${name.replace(/^Link/, 'link')}`;
  return (
    <Tooltip label={label}>
      <button
        type="button"
        aria-label={label}
        {...data}
        className={`${OUTLINE} cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus)`}
        style={percentStyle(box)}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation();
          onEdit(anchorOf(event.currentTarget));
        }}
      />
    </Tooltip>
  );
}

export function PdfPageLinkTool({
  matrix,
  width,
  height,
  fileLinks,
  added,
  nameOf,
  onDraw,
  onEdit,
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
}) {
  const [drawing, setDrawing] = useState<Drawing | null>(null);

  const viewOf = (layer: Element, client: { clientX: number; clientY: number }): PagePoint => {
    const rect = layer.getBoundingClientRect();
    return {
      x: ((client.clientX - rect.left) / rect.width) * width,
      y: ((client.clientY - rect.top) / rect.height) * height,
    };
  };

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
        return (
          <EditLink
            key={`f${id}`}
            box={linkBox(matrix, link.rect, width, height)}
            name={nameOf(link.target)}
            data={{ 'data-pdf-file-link': id }}
            onEdit={(anchor) => onEdit({ kind: 'file', link: { ...link, id } }, anchor)}
          />
        );
      })}
      {added.map((link) => (
        <EditLink
          key={link.name}
          box={linkBox(matrix, link.rect, width, height)}
          name={nameOf(link.target)}
          data={{ 'data-pdf-added-link': link.name }}
          onEdit={(anchor) => onEdit({ kind: 'added', link }, anchor)}
        />
      ))}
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
