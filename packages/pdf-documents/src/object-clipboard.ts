// Pictures, shapes, marks, text boxes and fields on the clipboard (docs/specs/035-pdf-documents/objects.md
// "Arranging": Copy, Cut, Paste, Duplicate, Where a paste lands, What travels, A copy too large to leave its window,
// What a paste refuses; marks.md "Changing a mark": Copy, cut, paste, duplicate; editing-text.md "Boxes as objects":
// Copy, Paste; building-fields.md "Arranging fields": Copy and paste): the LiveDoc text a copy writes,
// `livedoc.pdf-content` version 1, each object as an added picture or shape holds it, each mark, text box and field as
// it travels, and each picture's bytes; the marker written in its place past PDF_CLIPBOARD_MAX_CHARS; reading either
// back, checked as a string this never wrote; and where a paste lands on its page. Pure; plain values.
import { isBlobKey, type BlobKey } from '@livedoc/document';
import { AddedPicture, type AddedPictureEntry } from './added-picture';
import { AddedShape, type AddedShapeEntry } from './added-shape';
import { BuiltFields, type BuiltField } from './built-field';
import { StampPictureBytes } from './custom-stamp';
import type { Mark } from './mark';
import { MarkClipboard } from './mark-clipboard';
import type { PagePoint } from './engine-contract';
import {
  PDF_CLIPBOARD_MAX_CHARS,
  PDF_FIELD_COPIES_MAX,
  PDF_PAGE_MAX_OBJECTS_SHOWN,
  PDF_PASTE_OFFSET_PT,
  PDF_PICTURE_MAX_BYTES,
} from './limits';
import { OBJECT_PLACE_KEYS, ObjectPlace, type ObjectBounds } from './object-place';
import { TextBoxClipboard, type ClipboardTextBox } from './text-box-clipboard';

/** The clipboard text's kind: no other app's JSON is read as one. */
export const PDF_CLIPBOARD_KIND = 'livedoc.pdf-content';
/** The clipboard text's version: a later one is refused, never pasted in part. */
export const PDF_CLIPBOARD_VERSION = 1;

/** An object as the clipboard holds it: an added picture's or shape's entry, its place among its properties. */
export type ClipboardObject = AddedPictureEntry | AddedShapeEntry;

/** What was copied: from where, whether it was cut, the objects in their order, and each picture's bytes by key. */
export type ObjectClip = {
  /** The copy's own id: the marker past PDF_CLIPBOARD_MAX_CHARS names it. */
  readonly id: string;
  /** The PDF tab it was copied from, and its page there, by index. */
  readonly source: { readonly tab: string; readonly page: number };
  readonly cut: boolean;
  /** Lowest first, as they drew. */
  readonly objects: readonly ClipboardObject[];
  /** Lowest first, as they drew; each as it travels (mark-clipboard.ts). */
  readonly marks: readonly Mark[];
  /** Each as it travels (text-box-clipboard.ts). */
  readonly boxes: readonly ClipboardTextBox[];
  /** Fields built here, each as its entry holds it, its page the one it was copied from (building-fields.md). */
  readonly fields: readonly BuiltField[];
  readonly pictures: ReadonlyMap<BlobKey, Uint8Array>;
};

/** A clipboard text as read: a copy, a marker naming one in another window's keeping, or nothing of ours. */
export type ClipboardRead =
  | { readonly kind: 'clip'; readonly clip: ObjectClip }
  | { readonly kind: 'marker'; readonly id: string }
  | null;

/** The text written: the copy whole, or a marker where it is past PDF_CLIPBOARD_MAX_CHARS. */
export type ClipboardText = { readonly text: string; readonly inWindow: boolean };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

// Chunked so a large picture never passes the engine's argument limit.
const CHUNK = 0x8000;

/** Bytes as base64. */
export function base64Of(bytes: Uint8Array): string {
  let binary = '';
  for (let at = 0; at < bytes.length; at += CHUNK)
    binary += String.fromCharCode(...bytes.subarray(at, at + CHUNK));
  return btoa(binary);
}

/** Base64 as bytes; null where it is none. */
export function bytesOfBase64(text: string): Uint8Array<ArrayBuffer> | null {
  try {
    const binary = atob(text);
    const bytes = new Uint8Array(binary.length);
    for (let at = 0; at < binary.length; at += 1) bytes[at] = binary.charCodeAt(at);
    return bytes;
  } catch {
    return null;
  }
}

/** An object as the clipboard may hold it: checked as an added picture or shape is, rebuilt from what was read. */
function objectOf(value: unknown): ClipboardObject | null {
  const picture = AddedPicture.parse(value);
  if (picture) {
    const { picture: held, box, place, alt } = picture;
    return { ...AddedPicture.of(held, box, alt), ...place };
  }
  const shape = AddedShape.parse(value);
  if (!shape) return null;
  return {
    kind: 'shape',
    shape: shape.shape,
    points: shape.points.flatMap(({ x, y }) => [x, y]),
    closed: shape.closed,
    ...shape.look,
    ...shape.place,
  };
}

/** The box an object's entry draws in, and its place about it. */
function placedOf(object: ClipboardObject): { box: ObjectBounds; place: ObjectPlace } {
  const place = ObjectPlace.parse({ ...object, kind: 'object' }) ?? {};
  if (object.kind === 'picture') return { box: object.box, place };
  const xs = object.points.filter((_, at) => at % 2 === 0);
  const ys = object.points.filter((_, at) => at % 2 === 1);
  return { box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], place };
}

/** The box around an object's outline as it stands. */
function standingBox(object: ClipboardObject): ObjectBounds {
  const { box, place } = placedOf(object);
  const corners = ObjectPlace.corners(place, box);
  return [
    Math.min(...corners.map(({ x }) => x)),
    Math.min(...corners.map(({ y }) => y)),
    Math.max(...corners.map(({ x }) => x)),
    Math.max(...corners.map(({ y }) => y)),
  ];
}

/** An object given `place` whole: what it held of a place before taken away. */
function withPlace(object: ClipboardObject, place: ObjectPlace): ClipboardObject {
  const rest: Record<string, unknown> = { ...object };
  for (const key of OBJECT_PLACE_KEYS) delete rest[key];
  return { ...(rest as ClipboardObject), ...place };
}

/** How far a box must move to stand on `page`; held to its left and top where it is the larger. */
const heldBy = (box: ObjectBounds, page: ObjectBounds): PagePoint => {
  const along = (low: number, high: number, from: number, to: number, topFirst: boolean) => {
    if (high - low > to - from) return topFirst ? to - high : from - low;
    if (low < from) return from - low;
    if (high > to) return to - high;
    return 0;
  };
  return {
    x: along(box[0], box[2], page[0], page[2], false),
    y: along(box[1], box[3], page[1], page[3], true),
  };
};

/** How far boxes go: `steps` of PDF_PASTE_OFFSET_PT along `down`, then only as far as keeps them all on `page`. */
function moveOf(
  boxes: readonly ObjectBounds[],
  steps: number,
  down: PagePoint,
  page: ObjectBounds,
): PagePoint {
  const by = ObjectClipboard.offset(steps, down);
  const around: ObjectBounds = [
    Math.min(...boxes.map(([left]) => left)) + by.x,
    Math.min(...boxes.map(([, bottom]) => bottom)) + by.y,
    Math.max(...boxes.map(([, , right]) => right)) + by.x,
    Math.max(...boxes.map(([, , , top]) => top)) + by.y,
  ];
  const held = heldBy(around, page);
  return { x: by.x + held.x, y: by.y + held.y };
}

export const ObjectClipboard = {
  /** An added picture's or shape's entry as the clipboard holds it, its order left behind; null where it is none. */
  object: objectOf,

  /** The text a copy writes: whole within PDF_CLIPBOARD_MAX_CHARS, else a marker naming it. */
  text: (clip: ObjectClip): ClipboardText => {
    const head = { kind: PDF_CLIPBOARD_KIND, version: PDF_CLIPBOARD_VERSION, id: clip.id };
    const whole = JSON.stringify({
      ...head,
      source: clip.source,
      cut: clip.cut,
      objects: clip.objects,
      marks: clip.marks,
      boxes: clip.boxes,
      fields: clip.fields,
      pictures: Object.fromEntries(
        [...clip.pictures].map(([key, bytes]) => [key, base64Of(bytes)]),
      ),
    });
    if (whole.length <= PDF_CLIPBOARD_MAX_CHARS) return { text: whole, inWindow: false };
    return { text: JSON.stringify({ ...head, inWindow: true }), inWindow: true };
  },

  /**
   * A clipboard text as read; null where it is not ours, of a later version, past PDF_CLIPBOARD_MAX_CHARS or holds no
   * object. An object that is no added picture's or shape's, past PDF_PAGE_MAX_OBJECTS_SHOWN, or a picture whose bytes
   * are not held as a PNG or JPEG within PDF_PICTURE_MAX_BYTES, is left out. Never throws.
   */
  read: (text: string | null | undefined): ClipboardRead => {
    if (!text || text.length > PDF_CLIPBOARD_MAX_CHARS || !text.includes(PDF_CLIPBOARD_KIND))
      return null;
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      return null;
    }
    if (!isRecord(parsed) || parsed.kind !== PDF_CLIPBOARD_KIND) return null;
    if (parsed.version !== PDF_CLIPBOARD_VERSION || typeof parsed.id !== 'string') return null;
    if (parsed.inWindow === true) return { kind: 'marker', id: parsed.id };
    const { source, objects, pictures, marks, boxes, fields } = parsed;
    if (!isRecord(source) || typeof source.tab !== 'string') return null;
    if (typeof source.page !== 'number' || !Number.isInteger(source.page) || source.page < 0)
      return null;
    if (!Array.isArray(objects) || !isRecord(pictures)) return null;
    if (marks !== undefined && !Array.isArray(marks)) return null;
    if (boxes !== undefined && !Array.isArray(boxes)) return null;
    if (fields !== undefined && !Array.isArray(fields)) return null;
    const bytes = new Map<BlobKey, Uint8Array>();
    for (const [key, held] of Object.entries(pictures)) {
      if (!isBlobKey(key) || typeof held !== 'string') continue;
      const each = bytesOfBase64(held);
      if (each && each.length <= PDF_PICTURE_MAX_BYTES) bytes.set(key, each);
    }
    const kept = objects
      .slice(0, PDF_PAGE_MAX_OBJECTS_SHOWN)
      .map(objectOf)
      .filter((object): object is ClipboardObject => {
        if (!object) return false;
        if (object.kind !== 'picture') return true;
        const held = bytes.get(object.picture.key);
        return held !== undefined && StampPictureBytes.fit(object.picture.type, held);
      });
    const keptMarks = (marks ?? [])
      .slice(0, PDF_PAGE_MAX_OBJECTS_SHOWN)
      .map(MarkClipboard.read)
      .filter((mark): mark is Mark => {
        if (!mark) return false;
        if (mark.kind !== 'stamp' || !mark.picture) return true;
        const held = bytes.get(mark.picture.key);
        return held !== undefined && StampPictureBytes.fit(mark.picture.type, held);
      });
    const keptBoxes = (boxes ?? [])
      .slice(0, PDF_PAGE_MAX_OBJECTS_SHOWN)
      .map(TextBoxClipboard.read)
      .filter((box): box is ClipboardTextBox => box !== null);
    const keptFields = (fields ?? [])
      .slice(0, PDF_FIELD_COPIES_MAX)
      .map(BuiltFields.parse)
      .filter((field): field is BuiltField => field !== null);
    if (
      kept.length === 0 &&
      keptMarks.length === 0 &&
      keptBoxes.length === 0 &&
      keptFields.length === 0
    )
      return null;
    const used = new Set([
      ...kept.flatMap((object) => (object.kind === 'picture' ? [object.picture.key] : [])),
      ...keptMarks.flatMap((mark) =>
        mark.kind === 'stamp' && mark.picture ? [mark.picture.key] : [],
      ),
    ]);
    return {
      kind: 'clip',
      clip: {
        id: parsed.id,
        source: { tab: source.tab, page: source.page },
        cut: parsed.cut === true,
        objects: kept,
        marks: keptMarks,
        boxes: keptBoxes,
        fields: keptFields,
        pictures: new Map([...bytes].filter(([key]) => used.has(key))),
      },
    };
  },

  /** The box around an object's outline as it stands. */
  box: standingBox,

  /**
   * How many steps of PDF_PASTE_OFFSET_PT the `nth` paste (from 0) of `clip` onto `page` of `tab` lands from its
   * source: one more on its own page, in its own document, unless it was cut (objects.md "Where a paste lands").
   */
  steps: (clip: Pick<ObjectClip, 'source' | 'cut'>, tab: string, page: number, nth: number) =>
    nth + (!clip.cut && clip.source.tab === tab && clip.source.page === page ? 1 : 0),

  /** How far `steps` of PDF_PASTE_OFFSET_PT go right and down, `down` that way on the page (of any length). */
  offset: (steps: number, down: PagePoint): PagePoint => {
    const along = (steps * PDF_PASTE_OFFSET_PT * Math.SQRT2) / (Math.hypot(down.x, down.y) || 1);
    return { x: down.x * along, y: down.y * along };
  },

  /**
   * `objects` moved `steps` of PDF_PASTE_OFFSET_PT along `down`, a page point's way right and down as the page reads
   * upright (of any length), then only as far as keeps the box around them on `page`; never sized.
   */
  landed: (
    objects: readonly ClipboardObject[],
    steps: number,
    down: PagePoint,
    page: ObjectBounds,
  ): ClipboardObject[] => {
    if (objects.length === 0) return [];
    const move = moveOf(objects.map(standingBox), steps, down, page);
    return objects.map((object) =>
      withPlace(object, ObjectPlace.moved(placedOf(object).place, move)),
    );
  },

  /**
   * Text boxes moved as `landed` moves objects (editing-text.md "Boxes as objects": Paste), held on `page` by the box
   * around each outline as it stood when copied; never sized.
   */
  landedBoxes: (
    boxes: readonly ClipboardTextBox[],
    steps: number,
    down: PagePoint,
    page: ObjectBounds,
  ): ClipboardTextBox[] => {
    if (boxes.length === 0) return [];
    const move = moveOf(
      boxes.map(({ bounds }) => bounds),
      steps,
      down,
      page,
    );
    return boxes.map((box) => TextBoxClipboard.moved(box, move));
  },

  /**
   * Fields built moved as `landed` moves objects (building-fields.md "Arranging fields": Copy and paste), held on `page`
   * by the box around their rectangles; never sized.
   */
  landedFields: (
    fields: readonly BuiltField[],
    steps: number,
    down: PagePoint,
    page: ObjectBounds,
  ): BuiltField[] => {
    if (fields.length === 0) return [];
    const { x, y } = moveOf(
      fields.map(({ rect }) => rect),
      steps,
      down,
      page,
    );
    return fields.map((field) => {
      const [left, bottom, right, top] = field.rect;
      return { ...field, rect: [left + x, bottom + y, right + x, top + y] as const };
    });
  },
} as const;
