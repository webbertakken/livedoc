'use client';

// One page of a comparison (docs/specs/035-pdf-documents/document-tools.md "The compare view"): its picture drawn by
// its side's engine near view, and over it its differences tinted: deleted words red and struck through on the left,
// inserted words green and underlined on the right, so none is told by colour alone; the one stepped to ringed.
import type { PageInfo, PageMatrix, PageText, Quad, TextSpan } from '@livedoc/pdf-documents';
import { PageView, TextRange } from '@livedoc/pdf-documents';
import type { PdfPageDrawer } from '@/lib/pdf-document/pdf-page-drawer';
import { usePdfThumbnailPicture } from '@/lib/pdf-document/usePdfThumbnailPicture';
import { pointsOf } from './PdfMarksOverlay';

/** A tint on a page: its words' place in the page's text, and whether it is the difference stepped to. */
export type CompareTint = { readonly span: TextSpan; readonly current: boolean };

// The tints' colours: a deletion's red and an insertion's green, each strong enough for its line on paper.
const COLOURS = { deleted: '#c5221f', inserted: '#137333' } as const;
const TINT_OPACITY = 0.22;
const RING = '#1a73e8';

type Side = 'left' | 'right';

const middle = (a: { x: number; y: number }, b: { x: number; y: number }) => ({
  x: (a.x + b.x) / 2,
  y: (a.y + b.y) / 2,
});

function TintDrawn({ matrix, quad, side }: { matrix: PageMatrix; quad: Quad; side: Side }) {
  const [upperLeft, upperRight, lowerLeft, lowerRight] = PageView.quadToView(matrix, quad);
  // A deletion is struck through its middle; an insertion underlined along its foot.
  const [from, to] =
    side === 'left'
      ? [middle(upperLeft!, lowerLeft!), middle(upperRight!, lowerRight!)]
      : [lowerLeft!, lowerRight!];
  const colour = side === 'left' ? COLOURS.deleted : COLOURS.inserted;
  return (
    <g>
      <polygon points={pointsOf(matrix, quad)} fill={colour} fillOpacity={TINT_OPACITY} />
      <line
        x1={from.x}
        y1={from.y}
        x2={to.x}
        y2={to.y}
        stroke={colour}
        strokeWidth={1}
        vectorEffect="non-scaling-stroke"
      />
    </g>
  );
}

export function PdfComparePage({
  side,
  index,
  page,
  text,
  tints,
  width,
  drawer,
  wanted,
  held,
  outline,
}: {
  side: Side;
  index: number;
  page: PageInfo;
  text: PageText | null;
  tints: readonly CompareTint[];
  /** Its width in CSS pixels. */
  width: number;
  drawer: PdfPageDrawer;
  wanted: boolean;
  held: boolean;
  /** A page added or removed is outlined in its side's colour. */
  outline: boolean;
}) {
  const picture = usePdfThumbnailPicture({
    index,
    page,
    width,
    line: 'grid',
    wanted,
    held,
    drawer,
    drawing: 0,
  });
  const height = (width * page.height) / page.width;
  const { attach, toView } = picture;
  return (
    <span
      data-pdf-compare-page={`${side}:${index + 1}`}
      className="relative block bg-(--pdf-paper) shadow-sm"
      style={{
        width,
        height,
        outline: outline
          ? `2px solid ${side === 'left' ? COLOURS.deleted : COLOURS.inserted}`
          : undefined,
      }}
    >
      <canvas ref={attach} aria-hidden="true" className="block h-full w-full" />
      {toView && text && tints.length > 0 ? (
        <svg
          aria-hidden="true"
          viewBox={`0 0 ${page.width} ${page.height}`}
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 h-full w-full"
        >
          {tints.map((tint) => {
            const quads = TextRange.quads(text, [tint.span]);
            return (
              <g key={`${tint.span[0]}:${tint.span[1]}`} data-pdf-compare-tint={side}>
                {quads.map((quad, at) => (
                  <TintDrawn key={at} matrix={toView} quad={quad} side={side} />
                ))}
                {tint.current
                  ? quads.map((quad, at) => (
                      <polygon
                        key={`ring${at}`}
                        data-pdf-compare-current=""
                        points={pointsOf(toView, quad)}
                        fill="none"
                        stroke={RING}
                        strokeWidth={2}
                        vectorEffect="non-scaling-stroke"
                      />
                    ))
                  : null}
              </g>
            );
          })}
        </svg>
      ) : null}
    </span>
  );
}
