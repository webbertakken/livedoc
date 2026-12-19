// Pages resized (docs/specs/035-pdf-documents/organising-pages.md "Rotating, cropping and resizing": Resize): each page
// given a sheet and a crop box of the size asked, as it is shown, centred on the box it was shown within, so the
// content keeps its size and place; one change and one undo step made at the first page.
import {
  PageBoxes,
  PdfChange,
  PdfChangeset,
  PdfLiveChanges,
  type PageBoxesRead,
  type PageInfo,
  type PageName,
  type PdfChange as Change,
} from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { PDF_POINTS_PER_MM, type PdfPagesCropping } from './pdf-page-crop';
import { PDF_LOCAL_ORIGIN } from './pdf-undo';

/** The standard sizes Resize pages offers, upright, in points `(default)`. */
export const PDF_PAGE_SIZES = [
  { name: 'A3', size: [841.89, 1190.55] },
  { name: 'A4', size: [595.28, 841.89] },
  { name: 'A5', size: [419.53, 595.28] },
  { name: 'Letter', size: [612, 792] },
  { name: 'Legal', size: [612, 1008] },
  { name: 'Tabloid', size: [792, 1224] },
] as const;

export type PdfPageSizeName = (typeof PDF_PAGE_SIZES)[number]['name'];

/** How near, in points, a page's size is read as a standard one. */
const NEAR_PT = 1;

/** The standard size a page's size is, either way up; null where it is none. */
export function pdfPageSizeNamed([width, height]: readonly [number, number]): {
  name: PdfPageSizeName;
  landscape: boolean;
} | null {
  const near = (a: number, b: number) => Math.abs(a - b) <= NEAR_PT;
  for (const { name, size } of PDF_PAGE_SIZES) {
    if (near(width, size[0]) && near(height, size[1])) return { name, landscape: false };
    if (near(width, size[1]) && near(height, size[0])) return { name, landscape: true };
  }
  return null;
}

/** A size in points as millimetres, to a tenth. */
export const pdfSizeShown = ([width, height]: readonly [number, number]): [number, number] => [
  Math.round((width / PDF_POINTS_PER_MM) * 10) / 10,
  Math.round((height / PDF_POINTS_PER_MM) * 10) / 10,
];

/**
 * Resizes each page to `size` (as shown, in points), as one step; answers how many changed, 0 where none did or the
 * size is out of a page's bounds. `reads` are the pages' boxes as shown, by their place in `pages`.
 */
export function resizePdfPages(
  { doc, undo }: PdfPagesCropping,
  pages: readonly { readonly name: PageName; readonly rotation: PageInfo['rotation'] }[],
  reads: readonly (PageBoxesRead | null)[],
  size: readonly [number, number],
): number {
  const changes = pages.flatMap(({ name, rotation }, at): Change[] => {
    const read = reads[at];
    const box = read ? PageBoxes.resized(read.crop, size, rotation) : null;
    const change = box
      ? PdfChange.setPageBoxes(name, PdfLiveChanges.pageEntry(doc, name), { media: box, crop: box })
      : null;
    return change ? [change] : [];
  });
  if (changes.length === 0) return 0;
  const apply = () => PdfChangeset.apply(doc, changes, PDF_LOCAL_ORIGIN);
  const result = undo ? undo.step({ page: changes[0]!.id as PageName }, apply) : apply();
  if (!result.ok) {
    debugLog(`[pdf] pages-refused reason=${result.refusal}`);
    return 0;
  }
  debugLog(`[pdf] pages op=resize count=${changes.length}`);
  track('Pdf', 'Changed', 'Pages.Resized');
  return changes.length;
}
