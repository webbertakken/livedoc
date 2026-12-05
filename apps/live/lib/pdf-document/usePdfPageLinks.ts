'use client';

// A page's links (docs/specs/035-pdf-documents/reading-surface.md "Following a link"): read once its picture is drawn,
// again for another drawer (a replaced stored file); none until the drawer the page shows has been read.
import { useEffect, useState } from 'react';
import type { PageLink, PdfEngine } from '@livedoc/pdf-documents';
import type { PdfPageDrawer } from './pdf-page-drawer';

export function usePdfPageLinks(
  engine: Pick<PdfEngine, 'links'>,
  index: number,
  // The drawer the page's picture was drawn by; none until it is drawn.
  drawnBy: PdfPageDrawer | null,
): readonly PageLink[] | null {
  const [held, setHeld] = useState<{ by: PdfPageDrawer; links: readonly PageLink[] } | null>(null);
  useEffect(() => {
    if (!drawnBy || held?.by === drawnBy) return;
    let gone = false;
    void engine.links(index).then((read) => {
      if (!gone) setHeld({ by: drawnBy, links: read });
    });
    return () => {
      gone = true;
    };
  }, [drawnBy, held, engine, index]);
  return held && held.by === drawnBy ? held.links : null;
}
