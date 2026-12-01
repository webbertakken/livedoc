'use client';

// A chart, image over cells or picture in a cell on a previewed printed page (docs/specs/029-sheets/files-and-print.md
// "Print", D701): drawn in its box and cut to the part that prints, as the PDF draws it. A chart is its own SVG as an
// image; a gallery image is read with the spreadsheet's access, and shows nothing while it loads or when it cannot be
// read, as it is left out of the PDF.
import { createContext, useContext, useId, useMemo } from 'react';
import { useImageBlobUrl } from '@/hooks/persistence/useImageBlobUrl';
import type { PrintObject } from '@/lib/spreadsheet/print/print-objects';
import type { PrintImageAccess } from '@/lib/spreadsheet/print/print-pdf';
import { sheetPictureSrc } from '../sheet-picture';

/** Where the previewed pages read gallery images from; none outside a spreadsheet's print view. */
export const PrintImageAccessContext = createContext<PrintImageAccess | null>(null);

export function PrintObjectView({ object }: { readonly object: PrintObject }) {
  const clip = useId();
  const access = useContext(PrintImageAccessContext);
  const { draw } = object;
  const chart = useMemo(() => (draw.kind === 'chart' ? sheetPictureSrc(draw.svg) : null), [draw]);
  const image = useImageBlobUrl(
    access?.ownerId ?? '',
    draw.kind === 'image' && access ? draw.imageId : null,
    { documentId: access?.documentId ?? '', shareCode: access?.shareCode ?? null },
  );
  const href = chart ?? (image.status === 'ready' ? image.src : null);
  if (!href) return null;
  const { box } = object;
  return (
    <g clipPath={`url(#${clip})`} data-print-object={draw.kind}>
      <clipPath id={clip}>
        <rect
          x={object.clip.x}
          y={object.clip.y}
          width={object.clip.width}
          height={object.clip.height}
        />
      </clipPath>
      <image
        href={href}
        x={box.x}
        y={box.y}
        width={box.width}
        height={box.height}
        preserveAspectRatio={
          draw.kind === 'image' && draw.fit === 'contain' ? 'xMidYMid meet' : 'none'
        }
      />
    </g>
  );
}
