'use client';

// A printed page in the print settings view (docs/specs/029-sheets/files-and-print.md "Print"): the very items the PDF
// is written from, drawn as an SVG on white paper, so what the view shows is what prints. A page is drawn only once it
// nears the view; until then it is an empty sheet of its size, so a long print costs only what is looked at. Its charts
// and pictures are drawn among the items where the PDF draws them (PrintObjectView).
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { LaidOutItem } from '@livedoc/pdf-documents/laid-out';
import type { DrawnPage } from '@/lib/spreadsheet/print/print-page-items';
import { PrintObjectView } from './PrintObjectView';

/** How far ahead of the view a page is drawn, in px. */
const DRAW_AHEAD_PX = 800;

/** Whether `box` has come near the view; true at once without an IntersectionObserver. Once near, it stays. */
export function useNearView(box: RefObject<HTMLElement | null>): boolean {
  const [near, setNear] = useState(() => typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    const element = box.current;
    if (!element || near) return;
    const watch = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setNear(true);
          watch.disconnect();
        }
      },
      { rootMargin: `${DRAW_AHEAD_PX}px` },
    );
    watch.observe(element);
    return () => watch.disconnect();
  }, [box, near]);
  return near;
}

/** A drawn page's items as an SVG filling its box, its view box the page's points. */
export function PrintItemsSvg({ drawn }: { readonly drawn: DrawnPage }) {
  const bold = useMemo(
    () => new Set(drawn.faces.filter((face) => face.bold).map((face) => face.id)),
    [drawn],
  );
  return (
    <svg
      viewBox={`0 0 ${drawn.page.width} ${drawn.page.height}`}
      className="block size-full"
      fontFamily="Arimo, Arial, sans-serif"
      aria-hidden="true"
    >
      {drawn.page.items.slice(0, drawn.objectsAt).map((item, at) => (
        <Item key={at} item={item} bold={(face) => bold.has(face)} />
      ))}
      {drawn.objects.map((object) => (
        <PrintObjectView key={object.id} object={object} />
      ))}
      {drawn.page.items.slice(drawn.objectsAt).map((item, at) => (
        <Item key={drawn.objectsAt + at} item={item} bold={(face) => bold.has(face)} />
      ))}
    </svg>
  );
}

function Item({ item, bold }: { item: LaidOutItem; bold: (face: string) => boolean }) {
  switch (item.kind) {
    case 'box':
      return (
        <rect
          x={item.x}
          y={item.y}
          width={item.width}
          height={item.height}
          fill={item.colour}
          {...(item.radius ? { rx: item.radius } : {})}
          {...(item.opacity !== undefined ? { fillOpacity: item.opacity } : {})}
        />
      );
    case 'path':
      return (
        <polyline
          points={item.points.map(([x, y]) => `${x},${y}`).join(' ')}
          fill="none"
          stroke={item.colour}
          strokeWidth={item.width}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      );
    case 'line':
      return (
        <line
          x1={item.x1}
          y1={item.y1}
          x2={item.x2}
          y2={item.y2}
          stroke={item.colour}
          strokeWidth={item.width}
          {...(item.dash
            ? {
                strokeDasharray:
                  item.dash === 'dashed'
                    ? `${item.width * 3} ${item.width * 2}`
                    : `${item.width} ${item.width * 1.5}`,
              }
            : {})}
        />
      );
    case 'text':
      return (
        <text
          x={item.x}
          y={item.baseline}
          fontSize={item.size}
          fill={item.colour}
          fontWeight={bold(item.face) ? 700 : 400}
          {...(item.turn ? { transform: `rotate(${-item.turn} ${item.x} ${item.baseline})` } : {})}
          {...(item.width > 0 ? { textLength: item.width, lengthAdjust: 'spacingAndGlyphs' } : {})}
        >
          {item.text}
        </text>
      );
    default:
      return null;
  }
}

export function PrintPagePreview({
  number,
  count,
  size,
  draw,
}: {
  readonly number: number;
  readonly count: number;
  /** The page's size in points, known before it is drawn. */
  readonly size: { readonly width: number; readonly height: number };
  /** Draws the print's page at an index. */
  readonly draw: (index: number) => DrawnPage;
}) {
  const box = useRef<HTMLDivElement | null>(null);
  const near = useNearView(box);
  const drawn = useMemo(() => (near ? draw(number - 1) : null), [near, draw, number]);
  return (
    <div
      ref={box}
      role="img"
      aria-label={`Page ${number} of ${count}`}
      data-print-page={number}
      className="w-full max-w-[min(100%,48rem)] bg-white shadow-md ring-1 ring-black/10"
      style={{ aspectRatio: `${size.width} / ${size.height}` }}
    >
      {drawn ? <PrintItemsSvg drawn={drawn} /> : null}
    </div>
  );
}
