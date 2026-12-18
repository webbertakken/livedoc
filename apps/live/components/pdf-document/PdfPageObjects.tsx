'use client';

// A page's pictures and shapes with the Object tool in hand (docs/specs/035-pdf-documents/objects.md "Selecting",
// "Placing", "Keyboard and accessibility"): the page takes every press, so text is not selected under the tool. The
// object under the pointer is outlined in the focus colour; the selected one shows its outline, four corner and four
// side handles and a rotate handle above its top, each a 24 px target, 44 on touch. A picture in cropping shows its
// outline as uncut dashed and hollow handles that cut its sides, and no rotate handle. Several selected each show their
// outline and no handles; a drag from where no object is shows its rectangle dashed; a move shows the smart guides it
// meets as thin lines across the page. Each object is a button to
// assistive technology, named by what it is and its page, reached by ⇥ in the order the page draws them; focused, it
// is selected and takes the keys that move, resize and delete it. Nothing of the file is drawn as markup.
import { useMemo, useRef, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import {
  ObjectPlace,
  PageView,
  type PageMatrix,
  type PageObject,
  type PagePoint,
  type PdfEngine,
} from '@livedoc/pdf-documents';
import { objectHandlePlaces, uncutCorners } from '@/lib/pdf-document/pdf-object-gesture';
import { pageBoxOf } from '@/lib/pdf-document/pdf-typed';
import type { PdfPageDrawer } from '@/lib/pdf-document/pdf-page-drawer';
import type { PdfObjectEdits } from '@/lib/pdf-document/usePdfObjectEdits';
import { usePdfPageObjects } from '@/lib/pdf-document/usePdfPageObjects';

/**
 * An object's name to assistive technology: what it is, a picture with its description, and its page (objects.md
 * "Keyboard and accessibility").
 */
export function pageObjectName(object: PageObject, pageNumber: number): string {
  const what =
    object.kind === 'shape'
      ? 'Shape'
      : object.alt
        ? `Picture: ${object.alt}`
        : 'Picture, no description';
  return `${what}, page ${pageNumber}`;
}

/** What a picture with no description says it lacks: the action that adds one. */
export const NO_DESCRIPTION_HINT = 'Format, Alternative text describes it.';

export function PdfPageObjects({
  engine,
  edits,
  index,
  matrix,
  width,
  height,
  gap,
  reach,
  snap,
  drawnBy,
}: {
  engine: Pick<PdfEngine, 'pageObjects'>;
  edits: PdfObjectEdits;
  index: number;
  // Page space to view space, as the page is drawn.
  matrix: PageMatrix;
  // The page as it shows, in points: the view space's size.
  width: number;
  height: number;
  // PDF_ROTATE_HANDLE_GAP_PX in view units at the page's scale.
  gap: number;
  // How far from an outline a press still reaches its object, in view units.
  reach: number;
  // PDF_GUIDE_SNAP_PX in view units at the page's scale.
  snap: number;
  drawnBy: PdfPageDrawer | null;
}) {
  const box = useRef<HTMLDivElement>(null);
  const viewOf = (event: { clientX: number; clientY: number }): PagePoint => {
    const rect = box.current!.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / (rect.width || 1)) * width,
      y: ((event.clientY - rect.top) / (rect.height || 1)) * height,
    };
  };
  const pageBox = useMemo(() => pageBoxOf(matrix, { width, height }), [matrix, width, height]);
  const page = usePdfPageObjects({
    ...{ engine, edits, index, matrix, drawnBy, reach, snap, pageBox, viewOf },
    active: true,
  });
  const { objects, picked, selected, hovered, cropping, rectangle, guides } = page;
  const isPicked = (object: PageObject) => picked.some(({ name }) => name === object.name);
  const pointsOf = (corners: readonly PagePoint[]) =>
    corners
      .map((corner) => PageView.toView(matrix, corner))
      .map(({ x, y }) => `${x},${y}`)
      .join(' ');
  const outline = (object: PageObject) =>
    pointsOf(ObjectPlace.corners(page.placeOf(object), object.bounds));
  const at = ({ x, y }: PagePoint) => ({
    left: `${(x / width) * 100}%`,
    top: `${(y / height) * 100}%`,
  });
  const onKeyDown = (object: PageObject, event: ReactKeyboardEvent<SVGElement>) => {
    if (page.onKey(object, event)) {
      event.preventDefault();
      event.stopPropagation();
    }
  };
  const handles = selected
    ? objectHandlePlaces(page.placeOf(selected), selected.bounds, matrix, gap)
    : null;

  return (
    <div
      ref={box}
      data-pdf-objects={index + 1}
      className="pointer-events-auto absolute inset-0 cursor-default touch-none"
      onPointerDown={(event) => {
        const object = page.onPress(event);
        // The press is the page's, so the object's control is focused by hand: its keys follow.
        if (object)
          box.current?.querySelector<SVGElement>(`[data-pdf-object="${object.name}"]`)?.focus();
      }}
      onPointerMove={page.onHover}
      onPointerLeave={page.leave}
    >
      <svg
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        className="absolute inset-0 h-full w-full"
      >
        {objects.map((object) => {
          const strong = object.name === hovered || isPicked(object);
          return (
            <polygon
              key={object.name}
              role="button"
              tabIndex={0}
              aria-label={pageObjectName(object, index + 1)}
              aria-description={
                object.kind === 'picture' && !object.alt ? NO_DESCRIPTION_HINT : undefined
              }
              aria-pressed={isPicked(object)}
              data-pdf-object={object.name}
              data-pdf-object-kind={object.kind}
              points={outline(object)}
              vectorEffect="non-scaling-stroke"
              strokeWidth={strong ? 1.5 : 0}
              className="cursor-move fill-transparent stroke-(--office-focus) outline-none focus-visible:stroke-[2px]"
              onFocus={() => page.focus(object)}
              onKeyDown={(event) => onKeyDown(object, event)}
            />
          );
        })}
        {rectangle ? (
          <rect
            aria-hidden="true"
            data-pdf-objects-rectangle=""
            x={Math.min(rectangle.from.x, rectangle.to.x)}
            y={Math.min(rectangle.from.y, rectangle.to.y)}
            width={Math.abs(rectangle.to.x - rectangle.from.x)}
            height={Math.abs(rectangle.to.y - rectangle.from.y)}
            vectorEffect="non-scaling-stroke"
            strokeWidth={1}
            strokeDasharray="4 3"
            className="pointer-events-none fill-transparent stroke-(--office-focus)"
          />
        ) : null}
        {guides.map(({ axis, position, start, end }) => {
          const [from, to] = (
            axis === 'x'
              ? [
                  { x: position, y: start },
                  { x: position, y: end },
                ]
              : [
                  { x: start, y: position },
                  { x: end, y: position },
                ]
          ).map((point) => PageView.toView(matrix, point));
          return (
            <line
              key={`${axis}:${position}`}
              aria-hidden="true"
              data-pdf-object-guide={axis}
              x1={from!.x}
              y1={from!.y}
              x2={to!.x}
              y2={to!.y}
              vectorEffect="non-scaling-stroke"
              strokeWidth={1}
              className="pointer-events-none stroke-(--office-focus)"
            />
          );
        })}
        {selected && cropping ? (
          <polygon
            aria-hidden="true"
            data-pdf-object-uncut=""
            points={pointsOf(uncutCorners(page.placeOf(selected), selected.bounds))}
            vectorEffect="non-scaling-stroke"
            strokeWidth={1}
            strokeDasharray="4 3"
            className="pointer-events-none fill-transparent stroke-(--office-focus)"
          />
        ) : null}
        {handles && !cropping ? (
          <line
            aria-hidden="true"
            data-pdf-object-rotate-line=""
            x1={handles.foot.x}
            y1={handles.foot.y}
            x2={handles.knob.x}
            y2={handles.knob.y}
            strokeWidth={1.5}
            vectorEffect="non-scaling-stroke"
            className="stroke-(--office-focus)"
          />
        ) : null}
      </svg>
      {selected && handles
        ? [
            ...handles.handles.map(({ handle, at: place, cursor }) => (
              <span
                key={`${handle.x},${handle.y}`}
                aria-hidden="true"
                data-pdf-object-handle={`${handle.x},${handle.y}`}
                data-pdf-object-cropping={cropping ? '' : undefined}
                className="absolute flex size-chip -translate-x-1/2 -translate-y-1/2 touch-none items-center justify-center pointer-coarse:size-11"
                style={{ ...at(place), cursor }}
                onPointerDown={(event) =>
                  page.startDrag(selected, { kind: cropping ? 'crop' : 'size', handle }, event)
                }
              >
                <span
                  className={
                    cropping
                      ? 'size-2.5 border-2 border-(--office-focus) bg-(--office-ground)'
                      : 'size-2 rounded-control bg-(--office-focus) outline outline-1 outline-(--office-ground)'
                  }
                />
              </span>
            )),
            cropping ? null : (
              <span
                key="rotate"
                aria-hidden="true"
                data-pdf-object-handle="rotate"
                className="absolute flex size-chip -translate-x-1/2 -translate-y-1/2 cursor-grab touch-none items-center justify-center pointer-coarse:size-11"
                style={at(handles.knob)}
                onPointerDown={(event) => page.startDrag(selected, { kind: 'rotate' }, event)}
              >
                <span className="size-icon-chevron rounded-full bg-(--office-focus) outline outline-1 outline-(--office-ground)" />
              </span>
            ),
          ]
        : null}
    </div>
  );
}
