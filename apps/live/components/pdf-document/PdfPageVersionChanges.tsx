'use client';

// What a version changed on one page (docs/specs/035-pdf-documents/version-history.md "Show changes"; editing-text.md
// "Together"), each in the colour of whoever wrote it: the page ringed, a mark outlined and tinted, a text box tinted
// under its words, a field's places outlined. The change the keys went to is drawn stronger and scrolled into the
// middle of the view. Drawn over the page, never in its way: presses fall through, and a screen reader hears the
// change gone to from the panel.
import { useEffect, useRef } from 'react';
import {
  Mark,
  ObjectKey,
  ObjectName,
  PageView,
  PDF_TEXT_BOX_GAP_PT,
  TextBoxes,
  type PageClaims,
  type PageField,
  type PageMatrix,
  type PageName,
  type PagePoint,
  type PdfEngine,
} from '@livedoc/pdf-documents';
import {
  PdfVersionStopKey,
  type PdfVersionChangesShown,
} from '@/lib/pdf-document/pdf-version-changes';
import { usePdfPageTextBoxes } from '@/lib/pdf-document/usePdfPageTextBoxes';

/** How strongly a change is tinted (default): enough to see its colour, never to hide what is under it. */
const TINT = 0.18;
/** The outline's width in pixels, and the change gone to's. */
const LINE_PX = 2;
const CURRENT_LINE_PX = 4;

type Rect = readonly [number, number, number, number];

const pointsOf = (matrix: PageMatrix, corners: readonly PagePoint[]): string =>
  corners
    .map((corner) => PageView.toView(matrix, corner))
    .map(({ x, y }) => `${x},${y}`)
    .join(' ');

const cornersOf = ([left, bottom, right, top]: Rect, out = 0): PagePoint[] => [
  { x: left - out, y: bottom - out },
  { x: right + out, y: bottom - out },
  { x: right + out, y: top + out },
  { x: left - out, y: top + out },
];

/** One change drawn: outlined, tinted or both, in its writer's colour. */
function Change({
  stop,
  colour,
  points,
  current,
  tint,
  line,
}: {
  stop: string;
  colour: string;
  points: string;
  current: boolean;
  tint: boolean;
  line: boolean;
}) {
  const drawn = useRef<SVGPolygonElement | null>(null);
  useEffect(() => {
    if (current) drawn.current?.scrollIntoView?.({ block: 'center', inline: 'center' });
  }, [current]);
  return (
    <polygon
      ref={drawn}
      data-pdf-version-change={stop}
      data-pdf-version-colour={colour}
      {...(current ? { 'data-pdf-version-change-current': '' } : {})}
      points={points}
      fill={tint ? colour : 'none'}
      fillOpacity={tint ? TINT : undefined}
      stroke={line || current ? colour : 'none'}
      strokeWidth={current ? CURRENT_LINE_PX : LINE_PX}
      vectorEffect="non-scaling-stroke"
    />
  );
}

export function PdfPageVersionChanges({
  shown,
  engine,
  index,
  name,
  matrix,
  width,
  height,
  marks,
  fields,
  drawn,
  claims,
}: {
  shown: PdfVersionChangesShown;
  engine: Pick<PdfEngine, 'pageTextBoxes'>;
  index: number;
  name: PageName;
  // Page space to view space, as the picture under it was drawn.
  matrix: PageMatrix;
  // The page as it shows, in points.
  width: number;
  height: number;
  // The page's marks as drawn.
  marks: readonly Mark[];
  // The page's fields, once read.
  fields: readonly PageField[] | null;
  // The page's picture is drawn: its text boxes are read after it.
  drawn: boolean;
  // The page's edits' boxes and those grouped by hand.
  claims?: PageClaims;
}) {
  const boxesHere = [...shown.boxes.keys()].some((key) => ObjectKey.parse(key)?.page === name);
  const boxes = usePdfPageTextBoxes(engine, index, drawn, boxesHere, claims)?.boxes ?? [];
  const pageColour = shown.pages.get(name);
  const isCurrent = (stop: string) => shown.current === stop;
  return (
    <svg
      aria-hidden="true"
      data-pdf-version-changes={index + 1}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
    >
      {pageColour ? (
        <polygon
          data-pdf-version-change={PdfVersionStopKey.page(name)}
          data-pdf-version-colour={pageColour}
          {...(isCurrent(PdfVersionStopKey.page(name))
            ? { 'data-pdf-version-change-current': '' }
            : {})}
          points={`0,0 ${width},0 ${width},${height} 0,${height}`}
          fill="none"
          stroke={pageColour}
          strokeWidth={isCurrent(PdfVersionStopKey.page(name)) ? CURRENT_LINE_PX * 2 : LINE_PX * 2}
          vectorEffect="non-scaling-stroke"
        />
      ) : null}
      {boxes.flatMap((box) => {
        const key = ObjectKey.of(
          name,
          box.added ? box.added.name : ObjectName.of(box.fragments[0]!),
        );
        const colour = shown.boxes.get(key);
        if (!colour) return [];
        const stop = PdfVersionStopKey.box(key);
        return [
          <Change
            key={stop}
            {...{ stop, colour }}
            points={pointsOf(matrix, TextBoxes.outline(box, PDF_TEXT_BOX_GAP_PT))}
            current={isCurrent(stop)}
            tint
            line={false}
          />,
        ];
      })}
      {marks.flatMap((mark) => {
        const colour = shown.marks.get(mark.id);
        if (!colour) return [];
        const stop = PdfVersionStopKey.mark(mark.id);
        const out = 'width' in mark ? mark.width / 2 : 0;
        return [
          <Change
            key={stop}
            {...{ stop, colour }}
            points={pointsOf(matrix, cornersOf(Mark.bounds(mark), out))}
            current={isCurrent(stop)}
            tint
            line
          />,
        ];
      })}
      {(fields ?? []).flatMap((field, at) => {
        const colour = field.hidden ? undefined : shown.fields.get(field.name);
        if (!colour) return [];
        const stop = PdfVersionStopKey.field(field.name);
        return [
          <Change
            key={`${stop}:${at}`}
            {...{ stop, colour }}
            points={pointsOf(matrix, cornersOf(field.rect))}
            current={isCurrent(stop)}
            tint={false}
            line
          />,
        ];
      })}
    </svg>
  );
}
