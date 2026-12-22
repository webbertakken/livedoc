'use client';

// One page refused in its own frame (docs/specs/035-pdf-documents/opening.md "Refusals"; reading-surface.md "Errors"):
// a page the engine could not draw shows a glyph, one sentence and Try again on its paper, and the rest read on. The
// glyph is never the only thing that says it. A press here is the frame's, never the page's text or marks beneath.
import { lucideTriangleAlert } from '@livedoc/icons/lucide';
import { Button, Glyph, Prims } from '@livedoc/ui';

/** What a page the engine could not draw says. */
export const PDF_PAGE_REFUSED_COPY = 'This page couldn’t be drawn.';

export function PdfPageRefused({ onTryAgain }: { onTryAgain: () => void }) {
  return (
    <div
      data-pdf-page-refused=""
      className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-4 text-center text-(--pdf-paper-ink)"
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
    >
      <Glyph size={32} units={24} aria-hidden="true">
        <Prims prims={lucideTriangleAlert} />
      </Glyph>
      <p className="text-body">{PDF_PAGE_REFUSED_COPY}</p>
      <Button onClick={onTryAgain}>Try again</Button>
    </div>
  );
}
