// A thumbnail of the left panel (docs/specs/035-pdf-documents/reading-surface.md "Thumbnails"): its name, its
// caption, who is on its page, and its size, fitted into the thumbnail box upright as the file has the page.
import { PDF_THUMBNAIL_BOX_PX, type PageInfo } from '@livedoc/pdf-documents';

/** Millimetres a point: a point is a 72nd of an inch. */
const MM_A_POINT = 25.4 / 72;

const PEOPLE = new Intl.ListFormat('en-GB', { type: 'conjunction' });

export const PdfThumbnailCopy = {
  /** The Thumbnails panel's widening edge (organising-pages.md "The organise view") `(default)`. */
  widen: 'Widen Thumbnails into Organise pages',
  /** "Page 3", or "Page 4, iv" where the page's label is not its number. */
  name: (index: number, label: string | null): string => {
    const number = String(index + 1);
    return label && label !== number ? `Page ${number}, ${label}` : `Page ${number}`;
  },
  /** The page's label where the file gives one, else its number. */
  caption: (index: number, label: string | null): string => label || String(index + 1),
  /** "Ada and Ben are here"; empty for nobody. */
  /** "210 × 297 mm": a page's size as shown, in whole millimetres. */
  size: (page: Pick<PageInfo, 'width' | 'height'>): string =>
    `${Math.round(page.width * MM_A_POINT)} × ${Math.round(page.height * MM_A_POINT)} mm`,
  here: (names: readonly string[]): string =>
    names.length === 0 ? '' : `${PEOPLE.format(names)} ${names.length === 1 ? 'is' : 'are'} here`,
} as const;

/** The thumbnail's size in CSS pixels: the page fitted into the box (the panel's, or `box`), its longer side the box's. */
export function thumbnailSize(
  page: Pick<PageInfo, 'width' | 'height'>,
  box: number = PDF_THUMBNAIL_BOX_PX,
): {
  width: number;
  height: number;
} {
  const scale = box / Math.max(page.width, page.height);
  return { width: page.width * scale, height: page.height * scale };
}
