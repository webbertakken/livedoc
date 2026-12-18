// A picture added to a page in Editing (docs/specs/035-pdf-documents/objects.md "Pictures"; live-editing-and-storage.md
// "The layout": An added picture): its entry under a fresh object name, the picture a blob named by its key, the box it
// was added in and its place about that box, and its description; and where one lands on its page. Pure; plain values,
// checked as they arrive from other people's browsers.
import type { PagePoint } from './engine-contract';
import { CustomStamp, type StampPicture } from './custom-stamp';
import {
  PDF_MAX_COORDINATE,
  PDF_PICTURE_MAX_SIDE_PX,
  PDF_PICTURE_PAGE_MARGIN_PT,
  PDF_PROPERTY_MAX_CHARS,
} from './limits';
import { ObjectPlace, type ObjectBounds } from './object-place';
import { ObjectOrder } from './object-order';

/** (default) A picture's pixel at 96 to the inch: three quarters of a point (objects.md "Where it lands"). */
export const PDF_PICTURE_POINTS_PER_PIXEL = 0.75;

/** An added picture as the live changes hold it: its place's properties beside its own. */
export type AddedPictureEntry = ObjectPlace & {
  readonly kind: 'picture';
  readonly picture: StampPicture;
  readonly box: readonly [number, number, number, number];
  readonly alt?: string;
};

/** An added picture as read: its picture, its box, its place about it, and its description. */
export type AddedPictureRead = {
  readonly picture: StampPicture;
  readonly box: ObjectBounds;
  readonly place: ObjectPlace;
  readonly alt?: string;
  /** Its rank in the page's draw order (objects.md "Arranging"). */
  readonly order?: number;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const coordinate = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= PDF_MAX_COORDINATE;

/** A box as an entry holds it, where it is one: four coordinates in reach, of some area. */
function boxOf(value: unknown): ObjectBounds | null {
  if (!Array.isArray(value) || value.length !== 4 || !value.every(coordinate)) return null;
  const [left, bottom, right, top] = value as [number, number, number, number];
  return right > left && top > bottom ? [left, bottom, right, top] : null;
}

/** A description, where one is held: a string within its limit; empty is none. */
export const ObjectAlt = {
  /** The description as held, `undefined` where none; null where it is no description. */
  parse: (value: unknown): string | undefined | null => {
    if (value === undefined || value === '') return undefined;
    return typeof value === 'string' && value.length <= PDF_PROPERTY_MAX_CHARS ? value : null;
  },
  /** A description as typed, trimmed and held to its limit; empty where nothing is left. */
  of: (typed: string): string => typed.trim().slice(0, PDF_PROPERTY_MAX_CHARS),
} as const;

export const AddedPicture = {
  /** The entry of a picture added in `box`, described or not. */
  of: (picture: StampPicture, box: ObjectBounds, alt = ''): AddedPictureEntry => ({
    kind: 'picture',
    picture,
    box: [box[0], box[1], box[2], box[3]],
    ...(alt ? { alt } : {}),
  }),

  /** An added picture as the live changes hold it; null where a property is outside its limits, or malformed. */
  parse: (value: unknown): AddedPictureRead | null => {
    if (!isRecord(value) || value.kind !== 'picture') return null;
    const picture = CustomStamp.picture(value.picture, PDF_PICTURE_MAX_SIDE_PX);
    const box = boxOf(value.box);
    const place = ObjectPlace.parse({ ...value, kind: 'object' });
    const alt = ObjectAlt.parse(value.alt);
    const order = ObjectOrder.parse(value.order);
    if (!picture || !box || !place || alt === null || order === null) return null;
    return {
      picture,
      box,
      place,
      ...(alt ? { alt } : {}),
      ...(order === undefined ? {} : { order }),
    };
  },

  /**
   * Where a picture of `pixels` lands on a page whose box is `page` (objects.md "Where it lands"): its natural size
   * held within the page less its margins, its proportions kept, centred on `at` (the page's middle where none) and
   * moved only as far as keeps it within the margins.
   */
  landing: (
    pixels: { readonly width: number; readonly height: number },
    page: ObjectBounds,
    at?: PagePoint,
  ): ObjectBounds => {
    const [left, bottom, right, top] = page;
    const across = right - left;
    const up = top - bottom;
    // A page too small for the margins keeps half of itself for the picture.
    const margin = Math.min(PDF_PICTURE_PAGE_MARGIN_PT, across / 4, up / 4);
    const natural = {
      width: pixels.width * PDF_PICTURE_POINTS_PER_PIXEL,
      height: pixels.height * PDF_PICTURE_POINTS_PER_PIXEL,
    };
    const scale = Math.min(
      1,
      (across - 2 * margin) / natural.width,
      (up - 2 * margin) / natural.height,
    );
    const width = natural.width * scale;
    const height = natural.height * scale;
    const middle = at ?? { x: left + across / 2, y: bottom + up / 2 };
    const held = (value: number, from: number, to: number) =>
      Math.min(Math.max(value, from), Math.max(from, to));
    const x = held(middle.x, left + margin + width / 2, right - margin - width / 2);
    const y = held(middle.y, bottom + margin + height / 2, top - margin - height / 2);
    return [x - width / 2, y - height / 2, x + width / 2, y + height / 2];
  },
} as const;
