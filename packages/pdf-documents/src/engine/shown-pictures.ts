// How much of each picture the pages show (docs/specs/035-pdf-documents/redaction-and-protection.md "Cutting a picture to
// what shows"): every picture the pages and their forms draw, what the page's crop box and the clips around it leave of
// it, joined over every place it is drawn. Named by its stored bytes, which is how the writer finds the same picture
// among its objects. Nothing of the file is changed here.
import type { PageMatrix } from '../engine-contract';
import { PDF_MAX_TREE_DEPTH } from '../limits';
import type { Box } from '../mark';
import { PictureSamples, type ShownPart } from '../picture-samples';
import { boxOf, overlaps, shows } from './hidden-page-objects';
import { clipBoxOf } from './object-crop';
import { compose, IDENTITY, matrixOf } from './object-matrix';
import { shownBox } from './page-boxes-read';
import { rawBytes } from './read-pictures';
import type { ReaderFile } from './reader-file';
import { pictureKey } from './reduce-pictures';

// FPDF_PAGEOBJ_IMAGE and FPDF_PAGEOBJ_FORM.
const OBJECT_IMAGE = 3;
const OBJECT_FORM = 5;
// A matrix of six floats, and the width and height of a picture as two integers.
const SCRATCH_BYTES = 32;
const SIZE_AT = 24;

/** One place a picture is drawn: the page's index, and the object's place on it, down through the forms around it. */
export type PicturePlace = { readonly page: number; readonly path: readonly number[] };

/** A picture that shows only in part: what shows of it, and every place it is drawn. */
export type PartlyShown = { readonly shown: ShownPart; readonly places: readonly PicturePlace[] };

/** The pictures shown only in part, by `pictureKey`; and how many of them the reader gave no bytes of. */
export type PartlyShownRead = {
  readonly pictures: ReadonlyMap<string, PartlyShown>;
  readonly unread: number;
};

/** One place a picture is drawn, its size in pixels, and what shows of it there. */
type Placed = PicturePlace & {
  readonly width: number;
  readonly height: number;
  readonly shown: ShownPart;
};

const cutTo = (a: Box, b: Box): Box => [
  Math.max(a[0], b[0]),
  Math.max(a[1], b[1]),
  Math.min(a[2], b[2]),
  Math.min(a[3], b[3]),
];

/** The box around `box` drawn through `matrix`. */
function around([left, bottom, right, top]: Box, [a, b, c, d, e, f]: PageMatrix): Box {
  const xs = [left, right].flatMap((x) => [bottom, top].map((y) => a * x + c * y + e));
  const ys = [left, right].flatMap((x) => [bottom, top].map((y) => b * x + d * y + f));
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** `matrix` undone; null where it is flat, and draws nothing. */
function undone([a, b, c, d, e, f]: PageMatrix): PageMatrix | null {
  const det = a * d - b * c;
  if (!Number.isFinite(1 / det)) return null;
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
}

/** What `visible`, a box of the page, leaves of a picture drawn by `placed`, in the picture's own unit square. */
function partOf(placed: PageMatrix, visible: Box): ShownPart {
  const back = undone(placed);
  if (!back || visible[2] <= visible[0] || visible[3] <= visible[1]) return null;
  const part = cutTo(around(visible, back), [0, 0, 1, 1]);
  return part[2] > part[0] && part[3] > part[1] ? part : null;
}

const isPart = ({ shown, width, height }: Placed): boolean =>
  !PictureSamples.isWhole(PictureSamples.kept(shown, width, height), width, height);

const joined = (a: ShownPart, b: ShownPart): ShownPart =>
  a && b
    ? [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])]
    : (a ?? b);

/** Every place the page loaded as `page` draws a picture, but within an object of its own that shows nothing. */
function placesOn(file: ReaderFile, page: number, index: number): Placed[] {
  const { p } = file;
  const crop = shownBox(file, page);
  if (!crop) return [];
  const out: Placed[] = [];
  const at = file.alloc(SCRATCH_BYTES);
  const visit = (object: number, outer: PageMatrix, visible: Box, path: number[]): void => {
    const type = p.FPDFPageObj_GetType(object);
    if (type !== OBJECT_IMAGE && (type !== OBJECT_FORM || path.length > PDF_MAX_TREE_DEPTH)) return;
    const own = matrixOf(file, object, at);
    if (!own) return;
    const placed = compose(own, outer);
    // An object's clip is held where the object is drawn: on the page, or in the form around it.
    const clip = clipBoxOf(file, object);
    const left = clip ? cutTo(visible, around(clip, outer)) : visible;
    if (type === OBJECT_FORM) {
      const count = p.FPDFFormObj_CountObjects(object);
      for (let child = 0; child < count; child += 1)
        visit(p.FPDFFormObj_GetObject(object, child), placed, left, [...path, child]);
      return;
    }
    if (!p.FPDFImageObj_GetImagePixelSize(object, at + SIZE_AT, at + SIZE_AT + 4)) return;
    const width = file.runtime.getValue(at + SIZE_AT, 'i32') >>> 0;
    const height = file.runtime.getValue(at + SIZE_AT + 4, 'i32') >>> 0;
    if (width === 0 || height === 0) return;
    out.push({ page: index, path, width, height, shown: partOf(placed, left) });
  };
  try {
    const count = p.FPDFPage_CountObjects(page);
    for (let top = 0; top < count; top += 1) {
      const object = p.FPDFPage_GetObject(page, top);
      const box = boxOf(file, object, at);
      // An object that shows nothing at all is cropped-off content itself, taken away whole.
      if (box === 'clipped' || (shows(box) && !overlaps(box, crop))) continue;
      visit(object, IDENTITY, crop, [top]);
    }
  } finally {
    file.free(at);
  }
  return out;
}

/** The image object at `path` of a loaded page. */
function objectAt(file: ReaderFile, page: number, [first, ...rest]: readonly number[]): number {
  let object = file.p.FPDFPage_GetObject(page, first!);
  for (const at of rest) object = file.p.FPDFFormObj_GetObject(object, at);
  return object;
}

/** The pictures the file's pages show only in part. */
export function partlyShown(file: ReaderFile): PartlyShownRead {
  const places: Placed[] = [];
  for (let index = 0; index < file.count; index += 1)
    places.push(...(file.withPage(index, (page) => placesOn(file, page, index)) ?? []));
  // A picture's bytes are read only where one of its size shows in part: most files draw every picture whole.
  const sizeOf = ({ width, height }: Placed) => `${width}x${height}`;
  const sizes = new Set(places.filter(isPart).map(sizeOf));
  const pictures = new Map<string, { shown: ShownPart; places: Placed[] }>();
  let unread = 0;
  for (const place of places) {
    if (!sizes.has(sizeOf(place))) continue;
    const raw = file.withPage(place.page, (page) =>
      rawBytes(file, objectAt(file, page, place.path)),
    );
    if (!raw) {
      if (isPart(place)) unread += 1;
      continue;
    }
    const key = pictureKey(raw);
    const held = pictures.get(key);
    if (held) {
      held.shown = joined(held.shown, place.shown);
      held.places.push(place);
    } else pictures.set(key, { shown: place.shown, places: [place] });
  }
  return {
    pictures: new Map(
      [...pictures].flatMap(([key, { shown, places }]) =>
        isPart({ ...places[0]!, shown }) ? [[key, { shown, places }] as const] : [],
      ),
    ),
    unread,
  };
}

/**
 * Makes each picture at `places` an object of the file's own, where it was drawn from within its page's content (an
 * inline image): taken off the page and put back in its place, the reader writes it as one. False where one is within a
 * form, or a page's content could not be written.
 */
export function liftInline(file: ReaderFile, places: readonly PicturePlace[]): boolean {
  const { p } = file;
  const pages = new Map<number, number[]>();
  for (const { page, path } of places) {
    if (path.length > 1) return false;
    const objects = pages.get(page);
    if (objects) objects.push(path[0]!);
    else pages.set(page, [path[0]!]);
  }
  return [...pages].every(
    ([index, objects]) =>
      file.withPage(index, (page) => {
        for (const at of objects) {
          const object = p.FPDFPage_GetObject(page, at);
          if (!object || !p.FPDFPage_RemoveObject(page, object)) return false;
          if (!p.FPDFPage_InsertObjectAtIndex(page, object, at)) return false;
        }
        return p.FPDFPage_GenerateContent(page);
      }) === true,
  );
}
