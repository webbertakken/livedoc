// A link added to a page in Editing (docs/specs/035-pdf-documents/objects.md "Links"; live-editing-and-storage.md "The
// layout": An added link): its entry under a fresh object name, its rectangle in page space and where it goes, a page
// of the document by its name or an address a reader may open; the rectangle the Link tool draws; and where a press on
// it leads, a named place found by its id. Pure; plain values, checked as they arrive from other people's browsers.
import type { PagePoint } from './engine-contract';
import type { Quad } from './mark';
import { PDF_MAX_COORDINATE, PDF_OBJECT_MIN_SIZE_PT } from './limits';
import { LinkTarget } from './link-target';
import { LinkLook } from './link-look';
import { NamedPlace, PlaceId } from './named-place';
import type { ObjectBounds } from './object-place';
import { PageName } from './page-name';

/** Where an added link goes: a page of the document, a named place by its id, or an address a reader may open. */
export type AddedLinkTo =
  { readonly page: PageName } | { readonly place: PlaceId } | { readonly address: string };

/** An added link as the live changes hold it: its look's keys where visible, `locked` where locked. */
export type AddedLinkEntry = {
  readonly kind: 'link';
  readonly rect: ObjectBounds;
  readonly to: AddedLinkTo;
  readonly line?: string;
  readonly lineWidth?: LinkLook['lineWidth'];
  readonly lineStyle?: LinkLook['lineStyle'];
  readonly locked?: true;
};

/** An added link as read: its rectangle, where it goes, its look where visible and `locked` where locked. */
export type AddedLinkRead = {
  readonly rect: ObjectBounds;
  readonly to: AddedLinkTo;
  readonly look?: LinkLook;
  readonly locked?: true;
};

/** What an added link carries besides its rectangle and where it goes. */
export type AddedLinkExtras = { readonly look: LinkLook | null; readonly locked: boolean };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const coordinate = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= PDF_MAX_COORDINATE;

/** Where it goes, when the value is a page by its name, a place by its id, or an address a reader opens as written;
 *  else null. */
function toOf(value: unknown): AddedLinkTo | null {
  if (!isRecord(value)) return null;
  const keys = Object.keys(value);
  if (keys.length !== 1) return null;
  if ('page' in value) {
    const page = PageName.parse(value.page);
    return page ? { page } : null;
  }
  if ('place' in value) {
    const place = PlaceId.parse(value.place);
    return place ? { place } : null;
  }
  if (typeof value.address !== 'string') return null;
  const target = LinkTarget.ofAddress(value.address);
  // An address is held as a reader opens it: one written otherwise was never this app's.
  return target.kind === 'address' && target.address === value.address
    ? { address: target.address }
    : null;
}

/** One side of a line's rectangle held within `[low, high]`, grown to the narrowest side; null where it is outside. */
function sideOf(from: number, to: number, low: number, high: number): [number, number] | null {
  if (to <= low || from >= high) return null;
  const [start, end] = [Math.max(from, low), Math.min(to, high)];
  if (end - start >= PDF_OBJECT_MIN_SIZE_PT) return [start, end];
  const size = Math.min(PDF_OBJECT_MIN_SIZE_PT, high - low);
  const grown = Math.min(Math.max((start + end) / 2 - size / 2, low), high - size);
  return [grown, grown + size];
}

export const AddedLink = {
  of: (rect: ObjectBounds, to: AddedLinkTo, extras?: AddedLinkExtras): AddedLinkEntry => ({
    kind: 'link',
    rect,
    to,
    ...extras?.look,
    ...(extras?.locked ? { locked: true } : {}),
  }),

  /** An added link as the live changes hold it; null where its rectangle or where it goes is not one, or malformed. */
  parse: (value: unknown): AddedLinkRead | null => {
    if (!isRecord(value) || value.kind !== 'link') return null;
    const { rect } = value;
    if (!Array.isArray(rect) || rect.length !== 4 || !rect.every(coordinate)) return null;
    const [left, bottom, right, top] = rect as [number, number, number, number];
    if (right <= left || top <= bottom) return null;
    const to = toOf(value.to);
    if (!to) return null;
    const look = LinkLook.parse(value);
    return {
      rect: [left, bottom, right, top],
      to,
      ...(look ? { look } : {}),
      ...(value.locked === true ? { locked: true } : {}),
    };
  },

  /** Where it goes, as one of the checked shapes; null where the value is none. */
  toOf,

  /**
   * Where a link of the file goes, as an added link holds it: a named place, a page, or an address a reader opens;
   * null for a file, an action, an address never opened or a place deleted, which no added link holds (objects.md
   * "Links": Moving and resizing).
   */
  toOfTarget: (target: LinkTarget): AddedLinkTo | null =>
    target.kind === 'place'
      ? target.place
        ? { place: target.place }
        : { page: target.page }
      : target.kind === 'address'
        ? { address: target.address }
        : null,

  /**
   * Where a press on it leads, as a link of the file does: a page at its top, a place of `listed` where it is (nowhere
   * where it was deleted), or the address.
   */
  target: (to: AddedLinkTo, listed: readonly NamedPlace[]): LinkTarget =>
    'page' in to
      ? { kind: 'place', page: to.page, x: null, y: null }
      : 'place' in to
        ? NamedPlace.target(to.place, listed)
        : { kind: 'address', address: to.address },

  /**
   * The rectangle the Link tool draws between two corners on a page whose box is `page` (objects.md "Links": The Link
   * tool), held within the page. Null where a side comes under PDF_OBJECT_MIN_SIZE_PT.
   */
  drawn: (from: PagePoint, to: PagePoint, page: ObjectBounds): ObjectBounds | null => {
    const [pageLeft, pageBottom, pageRight, pageTop] = page;
    const xs = [from.x, to.x].map((x) => Math.min(Math.max(x, pageLeft), pageRight));
    const ys = [from.y, to.y].map((y) => Math.min(Math.max(y, pageBottom), pageTop));
    const rect: ObjectBounds = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    return rect[2] - rect[0] < PDF_OBJECT_MIN_SIZE_PT || rect[3] - rect[1] < PDF_OBJECT_MIN_SIZE_PT
      ? null
      : rect;
  },

  /**
   * The rectangles of the lines of a text selection, one a line, on a page whose box is `page` (objects.md "Links":
   * Linking text): held on the page, a side narrower than PDF_OBJECT_MIN_SIZE_PT grown about its middle and kept on
   * the page. A line wholly off the page is left out.
   */
  lines: (quads: readonly Quad[], page: ObjectBounds): ObjectBounds[] => {
    const [pageLeft, pageBottom, pageRight, pageTop] = page;
    const rects: ObjectBounds[] = [];
    for (const quad of quads) {
      const xs = [quad[0], quad[2], quad[4], quad[6]];
      const ys = [quad[1], quad[3], quad[5], quad[7]];
      const across = sideOf(Math.min(...xs), Math.max(...xs), pageLeft, pageRight);
      const up = sideOf(Math.min(...ys), Math.max(...ys), pageBottom, pageTop);
      if (across && up) rects.push([across[0], up[0], across[1], up[1]]);
    }
    return rects;
  },
} as const;
