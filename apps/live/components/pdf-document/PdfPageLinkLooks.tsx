'use client';

// The visible links of a page, drawn over it in every mode (docs/specs/035-pdf-documents/objects.md "Links": Look,
// Drawn): a rectangle's line inside its rectangle, an underline along its bottom, dashes of PDF_LINK_DASH_PT on and
// off; in its colour and width. An invisible link draws nothing, and one whose appearance the file holds is drawn by
// the page itself, never twice. Drawn in page space through the page's matrix, so it turns with the page.
import { memo } from 'react';
import {
  LinkLook,
  PageView,
  PDF_LINK_DASH_PT,
  type PageLink,
  type PageMatrix,
} from '@livedoc/pdf-documents';

const pointsOf = (matrix: PageMatrix, corners: readonly (readonly [number, number])[]): string =>
  corners
    .map(([x, y]) => PageView.toView(matrix, { x, y }))
    .map(({ x, y }) => `${x},${y}`)
    .join(' ');

function LinkLine({ matrix, link }: { matrix: PageMatrix; link: PageLink }) {
  const look = link.look!;
  const width = LinkLook.widthPt(look.lineWidth);
  const [left, bottom, right, top] = link.rect;
  const stroke = {
    stroke: look.line,
    strokeWidth: width,
    fill: 'none',
    ...(look.lineStyle === 'dashed'
      ? { strokeDasharray: `${PDF_LINK_DASH_PT} ${PDF_LINK_DASH_PT}` }
      : {}),
  };
  if (look.lineStyle === 'underline') {
    const from = PageView.toView(matrix, { x: left, y: bottom + width / 2 });
    const to = PageView.toView(matrix, { x: right, y: bottom + width / 2 });
    return (
      <line
        data-pdf-link-look="underline"
        x1={from.x}
        y1={from.y}
        x2={to.x}
        y2={to.y}
        {...stroke}
      />
    );
  }
  const inset = width / 2;
  const [l, b, r, t] = [left + inset, bottom + inset, right - inset, top - inset];
  return (
    <polygon
      data-pdf-link-look="rectangle"
      points={pointsOf(matrix, [
        [l, b],
        [r, b],
        [r, t],
        [l, t],
      ])}
      {...stroke}
    />
  );
}

export const PdfPageLinkLooks = memo(function PdfPageLinkLooks({
  matrix,
  width,
  height,
  links,
}: {
  // Page space to view space, as the picture under it was drawn.
  matrix: PageMatrix;
  // The page as it shows, in points: the view space's size.
  width: number;
  height: number;
  links: readonly PageLink[];
}) {
  const shown = links.filter((link) => link.look !== null && !link.drawn);
  if (shown.length === 0) return null;
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      aria-hidden="true"
      data-pdf-link-looks=""
      className="pointer-events-none absolute inset-0 h-full w-full"
    >
      {shown.map((link, at) => (
        <LinkLine key={link.id ?? `at${at}`} matrix={matrix} link={link} />
      ))}
    </svg>
  );
});
