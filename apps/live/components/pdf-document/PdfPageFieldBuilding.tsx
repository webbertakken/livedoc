'use client';

// Field building over a page (docs/specs/035-pdf-documents/building-fields.md "The field tools"): every field of the
// page shows as a dashed box named with its type and name. With a field tool in hand a drag draws a field, shown as it
// goes, and a press places one at its type's size, its top left at the press; let go, it is made. A field built here
// is a box that selects it, moved and resized as PdfBuiltFieldBox says; a place of a field of the file is a box that
// selects it and opens its properties, not yet moved (building-fields.md "A field of the file"); one the reader names
// no place of is shown, never changed. The page's own fields stand under the boxes as the file shown draws
// them.
import { useEffect, useRef, useState, type PointerEvent } from 'react';
import type { AlignmentGuide } from '@livedoc/document';
import {
  AddedLink,
  PageView,
  PDF_DRAG_SLOP_PX,
  type BuiltFieldType,
  type ObjectBounds,
  type PageField,
  type PageMatrix,
  type PageName,
  type PagePoint,
  type PdfFieldType,
} from '@livedoc/pdf-documents';
import { isBuiltShown } from '@/lib/pdf-document/pdf-field-naming';
import { FIELD_TOOL_LABELS, pressedBox } from '@/lib/pdf-document/pdf-field-tools';
import { pageRectOf, viewBoxOf, type ViewBox } from '@/lib/pdf-document/pdf-link-place';
import { pageBoxOf } from '@/lib/pdf-document/pdf-typed';
import { guideBoxOfView, shifted } from '@/lib/pdf-document/usePdfBoxDrag';
import { pageGuideBoxes } from '@/lib/pdf-document/pdf-object-guides';
import type { PdfBuiltFieldEntry, PdfPageBuilding } from '@/lib/pdf-document/usePdfFieldBuilding';
import { PdfBuiltFieldBox } from './PdfBuiltFieldBox';
import { PdfTabNumber } from './PdfTabNumber';
import { linkBox, percentStyle } from './PdfPageLinks';

/** The drag so far: where it started on screen, and its corners in view space. */
type Drawing = {
  readonly start: { x: number; y: number };
  readonly from: PagePoint;
  readonly to: PagePoint;
  readonly dragged: boolean;
  // ⇧ held as it started: a rectangle adds what it touches.
  readonly adding: boolean;
};

/** A field's type as building names it. */
const TYPE_WORDS: Readonly<Record<PdfFieldType | BuiltFieldType, string>> = {
  ...FIELD_TOOL_LABELS,
  text: 'Text field',
};

/** Whether two rectangles are the same, side by side. */
const sameRect = (a: ObjectBounds, b: ObjectBounds): boolean =>
  a.every((side, at) => side === b[at]);

/** The box around boxes, in view space. */
const aroundOf = (boxes: readonly ViewBox[]): ViewBox => ({
  left: Math.min(...boxes.map(({ left }) => left)),
  top: Math.min(...boxes.map(({ top }) => top)),
  right: Math.max(...boxes.map(({ right }) => right)),
  bottom: Math.max(...boxes.map(({ bottom }) => bottom)),
});

const BOX = 'absolute rounded-control border border-dashed';
const NAME =
  'pointer-events-none absolute bottom-full left-0 mb-px max-w-48 truncate rounded-control px-1 text-glyph';

export function PdfPageFieldBuilding({
  index,
  page,
  matrix,
  width,
  height,
  fields,
  built,
  building,
}: {
  index: number;
  page: PageName;
  // Page space to view space, as the picture under it was drawn.
  matrix: PageMatrix;
  // The page as it shows, in points: the view space's size.
  width: number;
  height: number;
  // The page's fields as the file shown reads them; null until read.
  fields: readonly PageField[] | null;
  // The fields built on this page.
  built: readonly PdfBuiltFieldEntry[];
  building: PdfPageBuilding;
}) {
  const [drawing, setDrawing] = useState<Drawing | null>(null);
  // How far a drag of one of several selected has moved them, shown as it goes.
  const [following, setFollowing] = useState<PagePoint | null>(null);
  // The guides a move meets as it goes (building-fields.md "Arranging fields": Guides).
  const [guides, setGuides] = useState<readonly AlignmentGuide[]>([]);
  const overlay = useRef<HTMLDivElement>(null);
  const { tool, onPageBox } = building;

  // The page's box as drawn, told to building: one field aligns and centres to it.
  useEffect(() => {
    onPageBox(page, pageBoxOf(matrix, { width, height }));
  }, [onPageBox, page, matrix, width, height]);

  // Several selected here move as one: the box around those that may move.
  const views = new Map(built.map(({ id, field }) => [id, viewBoxOf(matrix, field.rect)]));
  const moving = built.filter(
    ({ id, field }) => building.picked.includes(id) && field.locked !== true,
  );
  const group =
    building.picked.length > 1 && moving.length > 0
      ? aroundOf(moving.map(({ id }) => views.get(id)!))
      : null;
  const shiftAll = (by: PagePoint) => {
    const placements = moving.flatMap(({ id }) => {
      const rect = pageRectOf(matrix, shifted(views.get(id)!, by));
      return rect ? [{ id, rect }] : [];
    });
    if (placements.length > 0) building.onPlace(placements, 'moved');
  };
  // Every box a field built here has stood in: the file shown is written again a moment after a move, and until it
  // is, its widget there is the built field's, never a field of the file's own. Kept as it renders.
  const [stood, setStood] = useState<ReadonlyMap<string, readonly ObjectBounds[]>>(new Map());
  const unseen = built.filter(
    ({ id, field }) => !(stood.get(id) ?? []).some((rect) => sameRect(rect, field.rect)),
  );
  if (unseen.length > 0)
    setStood(
      new Map([
        ...stood,
        ...unseen.map(({ id, field }) => [id, (stood.get(id) ?? []).concat([field.rect])] as const),
      ]),
    );
  const builtHere = built.flatMap(({ id, field }) => [
    field,
    ...(stood.get(id) ?? []).map((rect) => ({ ...field, rect })),
  ]);
  const fileFields = (fields ?? []).filter((field) => !isBuiltShown(field, builtHere));
  // Each place's number in the page's tab order, from 1, while Show tab order is on: the fields read are in it.
  const read = fields ?? [];
  const numberOf = (field: (typeof built)[number]['field']) => {
    if (!building.numbered) return null;
    const at = read.findIndex((each) => isBuiltShown(each, [field]));
    return at < 0 ? null : at + 1;
  };
  // What a move snaps to: the page's box and margins, the file's own fields, and every field built here that it
  // does not move.
  const fixed = [
    ...pageGuideBoxes([0, 0, width, height]),
    ...fileFields.map((field) => guideBoxOfView(viewBoxOf(matrix, field.rect))),
  ];
  const snapFor = (id: string) =>
    fixed.concat(
      built.flatMap((each) =>
        each.id === id || (building.picked.includes(id) && building.picked.includes(each.id))
          ? []
          : [guideBoxOfView(views.get(each.id)!)],
      ),
    );

  const viewOf = (element: Element, client: { clientX: number; clientY: number }): PagePoint => {
    const rect = element.getBoundingClientRect();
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
    const start = { x: event.clientX, y: event.clientY };
    setDrawing({ start, from: at, to: at, dragged: false, adding: event.shiftKey });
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
    if (!tool) {
      // With no tool in hand a rectangle selects what it touches; a press selects none.
      if (drawing.dragged)
        building.onTouch(touched(drawing.from, viewOf(event.currentTarget, event)), drawing.adding);
      else if (!drawing.adding) building.onSelect(null);
      return;
    }
    const rect = drawing.dragged
      ? drawnRect(drawing.from, viewOf(event.currentTarget, event))
      : pageRectOf(
          matrix,
          pressedBox(tool, drawing.from, { left: 0, top: 0, right: width, bottom: height }),
        );
    if (rect) building.onMake(index, rect);
  };
  /** The fields built here a rectangle from `from` to `to` touches, in view space. */
  const touched = (from: PagePoint, to: PagePoint) => {
    const [left, right] = [Math.min(from.x, to.x), Math.max(from.x, to.x)];
    const [top, bottom] = [Math.min(from.y, to.y), Math.max(from.y, to.y)];
    return built.flatMap(({ id }) => {
      const box = views.get(id)!;
      const meets =
        box.left <= right && box.right >= left && box.top <= bottom && box.bottom >= top;
      return meets ? [id] : [];
    });
  };
  const drawnRect = (from: PagePoint, to: PagePoint) => {
    const [a, b] = [PageView.toPage(matrix, from), PageView.toPage(matrix, to)];
    return a && b ? AddedLink.drawn(a, b, pageBoxOf(matrix, { width, height })) : null;
  };

  const shown = drawing?.dragged ? drawing : null;
  return (
    <div
      ref={overlay}
      data-pdf-field-building={tool ?? ''}
      className={`pointer-events-auto absolute inset-0 touch-none ${tool ? 'cursor-crosshair' : ''}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => setDrawing(null)}
    >
      {fileFields.map((field, at) =>
        field.id ? (
          <PdfBuiltFieldBox
            key={field.id}
            id={field.id}
            name={field.name}
            label={`${TYPE_WORDS[field.type]}: ${field.name}`}
            box={viewBoxOf(matrix, field.rect)}
            shown={{ width, height }}
            selected={building.picked.includes(field.id)}
            locked={building.fileChanges.get(field.id)?.locked === true}
            focusNow={false}
            pointAt={(client) => viewOf(overlay.current ?? document.body, client)}
            pointsPerPixel={() => width / (overlay.current?.getBoundingClientRect().width || width)}
            onSelect={(adding) => building.onSelect(field.id, adding)}
            onOpen={() => field.id && building.onOpen(field.id)}
            onPlace={() => {}}
            onRemove={() => {}}
            tabNumber={building.numbered ? read.indexOf(field) + 1 : null}
            ofFile
          />
        ) : (
          <div
            key={`f${at}`}
            role="img"
            aria-label={`${TYPE_WORDS[field.type]}: ${field.name}`}
            data-pdf-file-field-box={field.name}
            className={`${BOX} border-(--office-muted)`}
            style={percentStyle(linkBox(matrix, field.rect, width, height))}
          >
            <span
              aria-hidden="true"
              className={`${NAME} bg-(--office-chrome) text-(--office-muted)`}
            >
              {field.name}
            </span>
            <PdfTabNumber number={building.numbered ? read.indexOf(field) + 1 : null} />
          </div>
        ),
      )}
      {(building.proposed?.(page) ?? []).map((proposal) => (
        <div
          key={proposal.key}
          aria-hidden="true"
          data-pdf-proposed-box={proposal.name}
          className={`${BOX} pointer-events-none border-(--office-focus) ${proposal.ticked ? '' : 'opacity-40'}`}
          style={percentStyle(linkBox(matrix, proposal.rect, width, height))}
        >
          <span className={`${NAME} bg-(--office-chrome) text-(--office-ink)`}>
            {proposal.name}
          </span>
        </div>
      ))}
      {built.map(({ id, field }) => (
        <PdfBuiltFieldBox
          key={id}
          id={id}
          name={field.name}
          label={`${TYPE_WORDS[field.type]}: ${field.name}`}
          box={views.get(id)!}
          shown={{ width, height }}
          selected={building.picked.includes(id)}
          locked={field.locked === true}
          focusNow={building.made === id}
          pointAt={(client) => viewOf(overlay.current ?? document.body, client)}
          pointsPerPixel={() => width / (overlay.current?.getBoundingClientRect().width || width)}
          onSelect={(adding) => building.onSelect(id, adding)}
          onOpen={() => building.onOpen(id)}
          onPlace={(box, placed) => {
            const rect = pageRectOf(matrix, box);
            if (rect) building.onPlace([{ id, rect }], placed);
          }}
          group={group && building.picked.includes(id) ? group : null}
          offset={
            following && building.picked.includes(id) && field.locked !== true ? following : null
          }
          onMoving={setFollowing}
          snapTo={snapFor(id)}
          onGuides={setGuides}
          tabNumber={numberOf(field)}
          onShift={shiftAll}
          onRemove={() => building.onRemove(id)}
        />
      ))}
      {guides.length > 0 ? (
        <svg
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="none"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full"
        >
          {guides.map(({ axis, position, start, end }) => (
            <line
              key={`${axis}:${position}`}
              data-pdf-field-guide={axis}
              x1={axis === 'x' ? position : start}
              y1={axis === 'x' ? start : position}
              x2={axis === 'x' ? position : end}
              y2={axis === 'x' ? end : position}
              vectorEffect="non-scaling-stroke"
              strokeWidth={1}
              className="stroke-(--office-focus)"
            />
          ))}
        </svg>
      ) : null}
      {shown ? (
        <svg
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="none"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full"
        >
          <rect
            data-pdf-field-drawing=""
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
