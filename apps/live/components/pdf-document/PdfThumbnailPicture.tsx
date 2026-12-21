'use client';

// A thumbnail's paper (docs/specs/035-pdf-documents/reading-surface.md "Thumbnails"; organising-pages.md "The organise
// view"): its picture, light paper always, LiveDoc's live marks over the file's own, and who is on its page as a dot in
// their colour, at most three, then "+2". The left panel's list and the organise view's grid share it.
import type { Mark, PageInfo } from '@livedoc/pdf-documents';
import type { PdfPresencePeer } from '@/lib/pdf-document/pdf-presence-store';
import type { PdfThumbnailPicture as Picture } from '@/lib/pdf-document/usePdfThumbnailPicture';
import { PdfMarksOverlay } from './PdfMarksOverlay';

/** The most people's dots on one thumbnail; the rest are counted ("+2"). */
const MOST_DOTS = 3;

export function PdfThumbnailPicture({
  onCanvas,
  toView,
  page,
  size,
  marks,
  people,
  outline,
  ring = null,
}: {
  /** Hands the picture's hook its canvas. */
  onCanvas: Picture['attach'];
  /** How the page maps to the picture shown; null while none is. */
  toView: Picture['toView'];
  page: Pick<PageInfo, 'width' | 'height'>;
  /** Its size in CSS pixels. */
  size: { readonly width: number; readonly height: number };
  marks: readonly Mark[];
  people: readonly PdfPresencePeer[];
  /** The outline's classes: the page in view's, a selected page's, or a plain one. */
  outline: string;
  /** A page a version changed, ringed in its writer's colour (version-history.md "Show changes"); none for others. */
  ring?: string | null;
}) {
  return (
    <span
      className={`relative block bg-(--pdf-paper) shadow-sm outline ${outline}`}
      {...(ring ? { 'data-pdf-thumbnail-changed': ring } : {})}
      style={{
        width: size.width,
        height: size.height,
        ...(ring ? { outlineColor: ring, outlineWidth: 3 } : {}),
      }}
    >
      <canvas ref={onCanvas} aria-hidden="true" className="block h-full w-full" />
      {toView ? (
        <PdfMarksOverlay matrix={toView} width={page.width} height={page.height} marks={marks} />
      ) : null}
      {people.length > 0 ? (
        <span aria-hidden="true" className="absolute top-1 right-1 flex items-center gap-0.5">
          {people.slice(0, MOST_DOTS).map((person) => (
            <span
              key={person.id}
              data-pdf-thumbnail-person={person.id}
              className="size-2.5 rounded-full ring-1 ring-(--pdf-paper)"
              style={{ backgroundColor: person.color }}
            />
          ))}
          {people.length > MOST_DOTS ? (
            <span className="rounded-full bg-(--pdf-paper) px-1 text-glyph text-(--pdf-paper-ink)">
              +{people.length - MOST_DOTS}
            </span>
          ) : null}
        </span>
      ) : null}
    </span>
  );
}
