'use client';

// The header and footer and the watermark dialogs' preview (docs/specs/035-pdf-documents/document-tools.md "The
// dialog", "A watermark"): the page in view as the engine draws it with the dialog's fields, small, drawn again each
// time the pages are, beside its text equal, which says what the fields draw on that page.
import { useEffect, useRef } from 'react';
import type { HeaderFooterPage, PageInfo, PdfEngine } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { PdfHeaderFooterCopy } from '@/lib/pdf-document/pdf-header-footer';

/** (default) The preview's width, in CSS pixels: a thumbnail a dialog column holds. */
const PREVIEW_WIDTH_PX = 160;

export function PdfArtifactPreview({
  engine,
  pages,
  page,
  drawn,
  caption,
}: {
  engine: Pick<PdfEngine, 'drawPage'>;
  pages: readonly PageInfo[];
  // The page in view, by index.
  page: number;
  // How many times the pages were drawn with the sets: the preview is drawn again with them.
  drawn: number;
  // What the fields draw on the page numbered so, in words; empty where nothing.
  caption: (at: HeaderFooterPage) => string;
}) {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const shown = pages[page];
  useEffect(() => {
    if (!shown) return;
    let live = true;
    const ratio = window.devicePixelRatio || 1;
    void engine.drawPage(page, (PREVIEW_WIDTH_PX / shown.width) * ratio).then(
      (bitmap) => {
        const element = canvas.current;
        const context = element?.getContext('2d');
        if (!live || !bitmap || !element || !context) return;
        element.width = bitmap.width;
        element.height = bitmap.height;
        context.putImageData(new ImageData(bitmap.rgba, bitmap.width, bitmap.height), 0, 0);
      },
      (error: unknown) => debugLog('[pdf] header-footer-preview-failed', String(error)),
    );
    return () => {
      live = false;
    };
  }, [engine, page, shown, drawn]);
  if (!shown) return null;
  const at = { page: page + 1, pages: pages.length };
  const words = caption(at);
  return (
    <figure className="flex flex-col items-start gap-2" data-pdf-header-preview="">
      <canvas
        ref={canvas}
        role="img"
        aria-label={PdfHeaderFooterCopy.previewOf(page + 1)}
        className="rounded-control border border-(--office-line) bg-(--pdf-paper)"
        style={{ width: PREVIEW_WIDTH_PX, height: (PREVIEW_WIDTH_PX * shown.height) / shown.width }}
      />
      <figcaption className="text-supporting text-(--office-muted)">
        {words || PdfHeaderFooterCopy.nothing}
      </figcaption>
    </figure>
  );
}
