// Pages cropped (docs/specs/035-pdf-documents/organising-pages.md "Rotating, cropping and resizing"): the box margins
// leave of each page's sheet, or the bounds of what is drawn on it, set as one change and one undo step made at the
// first page; Reset takes every box set here away. Marks, text and objects stand on the sheet, so they stay put.
import {
  PDF_MIN_PAGE_POINTS,
  PageBoxes,
  PdfChange,
  PdfChangeset,
  PdfLiveChanges,
  type Box,
  type PageBoxesRead,
  type PageBoxKind,
  type PageInfo,
  type PageMargins,
  type PageName,
  type PdfChange as Change,
} from '@livedoc/pdf-documents';
import type * as Y from 'yjs';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { PDF_LOCAL_ORIGIN, type PdfUndo } from './pdf-undo';

/** Points in a millimetre: the dialog's margins are in millimetres. */
export const PDF_POINTS_PER_MM = 72 / 25.4;

/** Which pages Crop pages acts on (organising-pages.md "Rotating, cropping and resizing"). */
export type PdfCropScope = 'page' | 'selected' | 'all' | 'odd' | 'even';

/** How a crop was made: by margins, or by each page's white margins. */
export type PdfCropHow = 'margins' | 'white';

export type PdfPagesCropping = { readonly doc: Y.Doc; readonly undo: PdfUndo | null };

/** The places of the pages a scope reaches: the page asked, the selection, or every page, odd or even by number. */
export function pdfCropIndexes(
  scope: PdfCropScope,
  { page, chosen, count }: { page: number; chosen: readonly number[]; count: number },
): number[] {
  if (scope === 'page') return [page];
  if (scope === 'selected') return [...chosen];
  const all = Array.from({ length: count }, (_, index) => index);
  if (scope === 'odd') return all.filter((index) => index % 2 === 0);
  if (scope === 'even') return all.filter((index) => index % 2 === 1);
  return all;
}

/**
 * The box of `kind` a page stands with now: the one set here, else the file's own; a trim, bleed or art box the file
 * lacks is its crop box (organising-pages.md "Rotating, cropping and resizing": Advanced).
 */
export function pdfPageBoxNow(
  read: PageBoxesRead,
  set: Partial<Record<PageBoxKind, Box>> | undefined,
  kind: PageBoxKind,
): Box {
  const crop = set?.crop ?? read.crop;
  if (kind === 'crop') return crop;
  return set?.[kind] ?? read[kind] ?? crop;
}

/** A page's margins for `kind` as the dialog shows them: millimetres, a tenth at most, none below 0. */
export function pdfMarginsShown(
  read: PageBoxesRead,
  set: Partial<Record<PageBoxKind, Box>> | undefined,
  kind: PageBoxKind,
  rotation: PageInfo['rotation'],
): PageMargins {
  const margins = PageBoxes.marginsOf(read.media, pdfPageBoxNow(read, set, kind), rotation);
  const mm = (points: number) => Math.max(0, Math.round((points / PDF_POINTS_PER_MM) * 10) / 10);
  return {
    top: mm(margins.top),
    bottom: mm(margins.bottom),
    left: mm(margins.left),
    right: mm(margins.right),
  };
}

/**
 * The boxes `margins` (in points, as shown) leave of each page's sheet, by name; or the first page they leave too
 * little of, by its place in `indexes`.
 */
export function pdfMarginBoxes(
  pages: readonly { readonly name: PageName; readonly rotation: PageInfo['rotation'] }[],
  reads: readonly (PageBoxesRead | null)[],
  margins: PageMargins,
): { ok: true; boxes: Map<PageName, Box> } | { ok: false; at: number } {
  const boxes = new Map<PageName, Box>();
  for (let at = 0; at < pages.length; at += 1) {
    const read = reads[at];
    if (!read) continue;
    const box = PageBoxes.boxOf(read.media, margins, pages[at]!.rotation);
    if (!box) return { ok: false, at };
    boxes.set(pages[at]!.name, box);
  }
  return { ok: true, boxes };
}

/**
 * The box each page is cropped to by Remove white margins: the bounds of what is drawn on it, at least
 * `PDF_MIN_PAGE_POINTS` each way about its middle; a page with nothing drawn is left out, keeping its box.
 */
export function pdfWhiteBoxes(
  names: readonly PageName[],
  bounds: readonly (Box | null)[],
): Map<PageName, Box> {
  const grown = (low: number, high: number): [number, number] => {
    const short = PDF_MIN_PAGE_POINTS - (high - low);
    return short > 0 ? [low - short / 2, high + short / 2] : [low, high];
  };
  const boxes = new Map<PageName, Box>();
  names.forEach((name, at) => {
    const box = bounds[at];
    if (!box) return;
    const [left, right] = grown(box[0], box[2]);
    const [bottom, top] = grown(box[1], box[3]);
    boxes.set(name, [left, bottom, right, top]);
  });
  return boxes;
}

const OPS: Record<PdfCropHow, string> = { margins: 'crop', white: 'crop-white' };
const EVENTS: Record<PdfCropHow, string> = {
  margins: 'Pages.Cropped',
  white: 'Pages.WhiteMarginsRemoved',
};

function made(
  { doc, undo }: PdfPagesCropping,
  first: PageName,
  changes: readonly Change[],
): boolean {
  if (changes.length === 0) return false;
  const apply = () => PdfChangeset.apply(doc, changes, PDF_LOCAL_ORIGIN);
  const result = undo ? undo.step({ page: first }, apply) : apply();
  if (!result.ok) debugLog(`[pdf] pages-refused reason=${result.refusal}`);
  return result.ok;
}

/** Sets each page's box of `kind`, as one step; answers how many pages changed, 0 where none did. */
export function cropPdfPages(
  cropping: PdfPagesCropping,
  boxes: ReadonlyMap<PageName, Box>,
  kind: PageBoxKind,
  how: PdfCropHow,
): number {
  const changes = [...boxes].flatMap(([name, box]): Change[] => {
    const change = PdfChange.setPageBox(
      name,
      PdfLiveChanges.pageEntry(cropping.doc, name),
      kind,
      box,
    );
    return change ? [change] : [];
  });
  const [first] = boxes.keys();
  if (!first || !made(cropping, first, changes)) return 0;
  const op = kind === 'crop' ? OPS[how] : 'box';
  debugLog(`[pdf] pages op=${op} count=${changes.length}`);
  track('Pdf', 'Changed', kind === 'crop' ? EVENTS[how] : 'Pages.BoxSet');
  return changes.length;
}

/** Gives each page named its own boxes back, as one step; answers how many changed, 0 where none had a box set. */
export function resetPdfPageBoxes(cropping: PdfPagesCropping, names: readonly PageName[]): number {
  const changes = names.flatMap((name): Change[] => {
    const change = PdfChange.resetPageBoxes(name, PdfLiveChanges.pageEntry(cropping.doc, name));
    return change ? [change] : [];
  });
  if (!names[0] || !made(cropping, names[0], changes)) return 0;
  debugLog(`[pdf] pages op=crop-reset count=${changes.length}`);
  track('Pdf', 'Changed', 'Pages.CropReset');
  return changes.length;
}
