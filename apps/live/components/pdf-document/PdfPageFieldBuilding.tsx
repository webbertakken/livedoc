'use client';

// Field building over a page (docs/specs/035-pdf-documents/building-fields.md "The field tools"): every field of the
// page shows as a dashed box named with its type and name. With a field tool in hand a drag draws a field, shown as it
// goes, and a press places one at its type's size, its top left at the press; let go, it is made. A field built here
// is a button that selects it, and Delete or ⌫ deletes the selected one; a field of the file is shown, never changed
// here. The page's own fields stand under the boxes as the file shown draws them.
import { useState, type PointerEvent } from 'react';
import {
  AddedLink,
  PageView,
  PDF_DRAG_SLOP_PX,
  type BuiltFieldType,
  type PageField,
  type PageMatrix,
  type PagePoint,
  type PdfFieldType,
} from '@livedoc/pdf-documents';
import { FIELD_TOOL_LABELS, pressedBox } from '@/lib/pdf-document/pdf-field-tools';
import { pageRectOf } from '@/lib/pdf-document/pdf-link-place';
import { pageBoxOf } from '@/lib/pdf-document/pdf-typed';
import type { PdfBuiltFieldEntry, PdfPageBuilding } from '@/lib/pdf-document/usePdfFieldBuilding';
import { linkBox, percentStyle } from './PdfPageLinks';

/** The drag so far: where it started on screen, and its corners in view space. */
type Drawing = {
  readonly start: { x: number; y: number };
  readonly from: PagePoint;
  readonly to: PagePoint;
  readonly dragged: boolean;
};

/** A field's type as building names it. */
const TYPE_WORDS: Readonly<Record<PdfFieldType | BuiltFieldType, string>> = {
  ...FIELD_TOOL_LABELS,
  text: 'Text field',
};

const BOX = 'absolute rounded-[2px] border border-dashed';
const NAME =
  'pointer-events-none absolute bottom-full left-0 mb-px max-w-48 truncate rounded-[2px] px-1 text-[10px] leading-4';

/** Whether a field the page reads is one built here: the same name in the same box. */
const isBuilt = (field: PageField, built: readonly PdfBuiltFieldEntry[]): boolean =>
  built.some(
    ({ field: own }) =>
      own.name === field.name &&
      own.rect.every((side, at) => Math.abs(side - field.rect[at]!) < 0.5),
  );

export function PdfPageFieldBuilding({
  index,
  matrix,
  width,
  height,
  fields,
  built,
  building,
}: {
  index: number;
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
  const { tool } = building;
  const fileFields = (fields ?? []).filter((field) => !isBuilt(field, built));

  const viewOf = (element: Element, client: { clientX: number; clientY: number }): PagePoint => {
    const rect = element.getBoundingClientRect();
    return {
      x: ((client.clientX - rect.left) / rect.width) * width,
      y: ((client.clientY - rect.top) / rect.height) * height,
    };
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !tool) return;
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
    if (!drawing || !tool) return;
    setDrawing(null);
    const rect = drawing.dragged
      ? drawnRect(drawing.from, viewOf(event.currentTarget, event))
      : pageRectOf(
          matrix,
          pressedBox(tool, drawing.from, { left: 0, top: 0, right: width, bottom: height }),
        );
    if (rect) building.onMake(index, rect);
  };
  const drawnRect = (from: PagePoint, to: PagePoint) => {
    const [a, b] = [PageView.toPage(matrix, from), PageView.toPage(matrix, to)];
    return a && b ? AddedLink.drawn(a, b, pageBoxOf(matrix, { width, height })) : null;
  };

  const shown = drawing?.dragged ? drawing : null;
  return (
    <div
      data-pdf-field-building={tool ?? ''}
      className={`absolute inset-0 touch-none ${tool ? 'pointer-events-auto cursor-crosshair' : 'pointer-events-none'}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => setDrawing(null)}
    >
      {fileFields.map((field, at) => (
        <div
          key={`f${at}`}
          role="img"
          aria-label={`${TYPE_WORDS[field.type]}: ${field.name}`}
          data-pdf-file-field-box={field.name}
          className={`${BOX} border-(--office-muted)`}
          style={percentStyle(linkBox(matrix, field.rect, width, height))}
        >
          <span aria-hidden="true" className={`${NAME} bg-(--office-chrome) text-(--office-muted)`}>
            {field.name}
          </span>
        </div>
      ))}
      {built.map(({ id, field }) => {
        const selected = building.selected === id;
        return (
          <button
            key={id}
            type="button"
            aria-label={`${TYPE_WORDS[field.type]}: ${field.name}`}
            aria-pressed={selected}
            data-pdf-built-field={id}
            className={`${BOX} pointer-events-auto cursor-pointer bg-transparent outline-none focus-visible:ring-2 focus-visible:ring-(--office-focus) ${
              selected ? 'border-2 border-solid border-(--office-focus)' : 'border-(--office-focus)'
            }`}
            style={percentStyle(linkBox(matrix, field.rect, width, height))}
            onPointerDown={(event) => {
              // A press on a field built is the field's: it selects it, whatever tool is in hand.
              event.stopPropagation();
              building.onSelect(id);
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Delete' && event.key !== 'Backspace') return;
              event.preventDefault();
              event.stopPropagation();
              building.onRemove(id);
            }}
          >
            <span
              aria-hidden="true"
              className={`${NAME} bg-(--office-primary) text-(--office-primary-ink)`}
            >
              {field.name}
            </span>
          </button>
        );
      })}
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
