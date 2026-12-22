// A page's pictures and shapes as Editing reads and changes them (docs/specs/035-pdf-documents/objects.md "Selecting",
// "Placing", "Pictures"): each of the page's own content objects that is not text, a picture with its description,
// and the edits held for the page applied as it is drawn or written. An edit names an object by its index in the page
// as the file has it, so every object is found before anything of the page changes: the text edits' own objects put
// in and taken out after, then each object given its picture and description, placed, its clip with it, or taken out;
// last, each picture added drawn above the rest. Nothing is written to the page's content here.
import type { GuardedBounds } from '../edit-guard';
import { ObjectPlace, type ObjectBounds } from '../object-place';
import { PDF_PAGE_MAX_OBJECTS_SHOWN, PDF_PROPERTY_MAX_CHARS } from '../limits';
import type {
  AddedObjectEdit,
  AddedPictureEdit,
  AddedShapeEdit,
  ObjectEdit,
  PageObject,
  PageObjectKind,
  PageObjects,
} from '../page-objects';
import { ObjectName } from '../text-box-entry';
import { applyTextEdits } from './drawn-text-edits';
import { applyHeaderFooters } from './drawn-header-footers';
import { altOf, describe, newPicture, pictureBytesOf, putPicture } from './object-pictures';
import { clipBoxOf, clipped } from './object-crop';
import { readPageTags } from './read-tags';
import { readShapeLook, restyleShape } from './shape-looks';
import { dashShapePath, newShapePath } from './shape-paths';
import { drawInOrder, forgetTextFragments, ownRanks, type DrawRanks } from './draw-order';
import { ObjectOrder } from '../object-order';
import type { ReaderFile } from './reader-file';
import type { TagElement } from '../page-tags';

// FPDF_PAGEOBJ_PATH, FPDF_PAGEOBJ_IMAGE, FPDF_PAGEOBJ_SHADING and FPDF_PAGEOBJ_FORM.
const KINDS: Readonly<Record<number, PageObjectKind>> = {
  2: 'shape',
  3: 'picture',
  4: 'shape',
  5: 'shape',
};
const OBJECT_PATH = 2;
const OBJECT_IMAGE = 3;
const FIGURE = 'Figure';
// How many half widths a pointed corner may reach, as the reader draws it: PDF's own default (ISO 32000-2, 8.4.3.5).
const MITER_LIMIT = 10;

/** The box around what an object draws, as the reader reckons it, cut by its clip; null where it gives none. */
function boundsOf(file: ReaderFile, object: number, at: number): ObjectBounds | null {
  if (!file.p.FPDFPageObj_GetBounds(object, at, at + 4, at + 8, at + 12)) return null;
  const [left, bottom, right, top] = [0, 4, 8, 12].map((offset) =>
    file.held(file.runtime.getValue(at + offset, 'float')),
  ) as [number, number, number, number];
  const clip = clipBoxOf(file, object) ?? [left, bottom, right, top];
  const box = [
    Math.max(left, clip[0]),
    Math.max(bottom, clip[1]),
    Math.min(right, clip[2]),
    Math.min(top, clip[3]),
  ] as const;
  return box[2] >= box[0] && box[3] >= box[1] ? box : null;
}

/** The most a place sizes its object either way: how far an outline's reach grows with it. */
const scaleOf = (place: ObjectPlace): number =>
  Math.max(Math.abs(place.scaleX ?? 1), Math.abs(place.scaleY ?? 1));

/** Whether a place cuts its object: a crop of any side. */
const cuts = (place: ObjectPlace): boolean =>
  !!(place.cropLeft || place.cropBottom || place.cropRight || place.cropTop);

/** Whether a path draws anything: one neither filled nor stroked only clips. */
function draws(file: ReaderFile, object: number, at: number): boolean {
  if (file.p.FPDFPageObj_GetType(object) !== OBJECT_PATH) return true;
  if (!file.p.FPDFPath_GetDrawMode(object, at, at + 4)) return false;
  return file.runtime.getValue(at, 'i32') !== 0 || file.runtime.getValue(at + 4, 'i32') !== 0;
}

/** Each tagged `Figure`'s description, by the marked content it names. */
function figureAlts(elements: readonly TagElement[]): Map<number, string> {
  const alts = new Map<number, string>();
  const visit = (element: TagElement) => {
    for (const kid of element.kids) {
      if (typeof kid !== 'number') visit(kid);
      else if (element.type === FIGURE && element.alt) alts.set(kid, element.alt);
    }
  };
  for (const element of elements) visit(element);
  return alts;
}

/** The page's pictures and shapes, as the file has them, at most `most`; a picture with its description. */
export function readPageObjects(
  file: ReaderFile,
  index: number,
  most = PDF_PAGE_MAX_OBJECTS_SHOWN,
): PageObjects | null {
  const { p } = file;
  // A picture with no description of its own, by the marked content its tagged Figure may name.
  const tagged = new Map<number, number>();
  const read = file.withPage(index, (page): PageObjects => {
    const at = file.alloc(16);
    try {
      const objects: PageObject[] = [];
      const count = p.FPDFPage_CountObjects(page);
      for (let object = 0; object < count; object += 1) {
        const handle = p.FPDFPage_GetObject(page, object);
        const kind = KINDS[p.FPDFPageObj_GetType(handle)];
        if (!kind || !draws(file, handle, at)) continue;
        const bounds = boundsOf(file, handle, at);
        if (!bounds) continue;
        if (objects.length === most) {
          file.clamped('list');
          return { objects, cut: true, count };
        }
        const alt = kind === 'picture' ? altOf(file, handle, PDF_PROPERTY_MAX_CHARS) : '';
        const look =
          p.FPDFPageObj_GetType(handle) === OBJECT_PATH ? readShapeLook(file, handle, at) : null;
        const content = kind === 'picture' && !alt ? p.FPDFPageObj_GetMarkedContentID(handle) : -1;
        if (content >= 0) tagged.set(objects.length, content);
        objects.push({
          name: ObjectName.of(object),
          kind,
          bounds,
          ...(alt ? { alt } : {}),
          ...(look ? { look } : {}),
        });
      }
      return { objects, cut: false, count };
    } finally {
      file.free(at);
    }
  });
  if (!read || tagged.size === 0) return read;
  const alts = figureAlts(readPageTags(file, index)?.elements ?? []);
  const objects = read.objects.map((object, at) => {
    const alt = alts.get(tagged.get(at) ?? -1);
    return alt ? { ...object, alt } : object;
  });
  return { ...read, objects };
}

/** An object found for its edit before the page changes, with its bounds as read. */
type Found = { object: number; bounds: ObjectBounds; edit: ObjectEdit };

/** Where a placed object stands now, as a guard judges it: the box around its corners, `reach` wider each way. */
function guardedOf(place: ObjectPlace | undefined, bounds: ObjectBounds, reach = 0): GuardedBounds {
  const corners = ObjectPlace.corners(place, bounds);
  const xs = corners.map(({ x }) => x);
  const ys = corners.map(({ y }) => y);
  return {
    left: Math.min(...xs) - reach,
    bottom: Math.min(...ys) - reach,
    right: Math.max(...xs) + reach,
    top: Math.max(...ys) + reach,
    angle: 0,
  };
}

/** Carries an object, its clip with it, to where its place puts it about `bounds`. */
function placed(file: ReaderFile, object: number, place: ObjectPlace, bounds: ObjectBounds): void {
  if (ObjectPlace.isOwn(place)) return;
  const [a, b, c, d, e, f] = ObjectPlace.matrix(place, bounds);
  file.p.FPDFPageObj_Transform(object, a, b, c, d, e, f);
  // A clip is held in page space: it goes where its object goes, or the object is cut away where it went.
  file.p.FPDFPageObj_TransformClipPath(object, a, b, c, d, e, f);
}

/** A new path through `points`, closed or not, drawing nothing until it is given a look; 0 where it is refused. */
function newPath(file: ReaderFile, points: AddedShapeEdit['points'], closed: boolean): number {
  const { p } = file;
  const [first, ...rest] = points;
  if (!first) return 0;
  const path = p.FPDFPageObj_CreateNewPath(first.x, first.y);
  if (!path) return 0;
  for (const { x, y } of rest) p.FPDFPath_LineTo(path, x, y);
  if (closed) p.FPDFPath_Close(path);
  p.FPDFPath_SetDrawMode(path, 0, false);
  return path;
}

/**
 * Each picture added to the page drawn above the rest, then each shape added above them (objects.md "Shapes": In the
 * file); answers where each stands, for the guards. Each drawn is ranked in `ranks` from `count` on, pictures first
 * (objects.md "Arranging": A rank).
 */
function addObjects(
  file: ReaderFile,
  page: number,
  added: readonly AddedObjectEdit[],
  { ranks, count }: { ranks: DrawRanks; count: number },
): GuardedBounds[] {
  const guarded: GuardedBounds[] = [];
  const pictures = added.filter((each): each is AddedPictureEdit => 'picture' in each);
  const shapes = added.filter((each): each is AddedShapeEdit => 'points' in each);
  const rank = (object: number, at: number, order: number | undefined) =>
    ranks.set(object, {
      own: ObjectOrder.addedRank(count, at),
      ...(order === undefined ? {} : { order }),
    });
  for (const [at, { box, place, picture, alt, order }] of pictures.entries()) {
    const bytes = pictureBytesOf(file, picture);
    const drawn = bytes ? newPicture(file, page, box, picture, bytes) : 0;
    if (!drawn) {
      file.picturesMissing += 1;
      continue;
    }
    const object = cuts(place) ? clipped(file, drawn, ObjectPlace.box(place, box)) : drawn;
    if (!object) continue;
    placed(file, object, place, box);
    if (alt) describe(file, object, alt);
    file.p.FPDFPage_InsertObject(page, object);
    rank(object, at, order);
    guarded.push(guardedOf(place, box));
  }
  for (const [at, { box, place, points, closed, path, look, order }] of shapes.entries()) {
    const drawn = path ? newShapePath(file, path, points) : newPath(file, points, closed);
    if (!drawn) continue;
    const half = restyleShape(file, drawn, look);
    // A pointed corner reaches further than its line is wide, as far as the reader's miter limit lets it.
    const reach = half * scaleOf(place) * (path && !path.join ? MITER_LIMIT : 1);
    // A line style set since the copy was made is the shape's own over the dash it came with.
    if (path && !look.lineStyle) dashShapePath(file, drawn, path);
    const cut = cuts(place) ? ObjectPlace.box(place, box) : path?.clip;
    const object = cut ? clipped(file, drawn, cut) : drawn;
    if (!object) continue;
    placed(file, object, place, box);
    file.p.FPDFPage_InsertObject(page, object);
    rank(object, pictures.length + at, order);
    guarded.push(guardedOf(place, box, reach));
  }
  return guarded;
}

/**
 * The page loaded as `page` changed for drawing by the edits held for it: its pictures and shapes found, the text
 * edits applied, then each given its picture and description, placed or taken out, and the pictures added drawn; an
 * object cropped is cut where it stands first.
 * Answers where each object changed now stands, for the guards; an edit whose object is not there, or is text, is
 * not applied, and a picture whose bytes are not handed in is left as it was (counted in `picturesMissing`).
 */
export function applyPageEdits(file: ReaderFile, index: number, page: number): GuardedBounds[] {
  const edits = file.objectEdits.get(index) ?? [];
  const added = file.addedObjects.get(index) ?? [];
  const { p } = file;
  const found: Found[] = [];
  const count = p.FPDFPage_CountObjects(page);
  // Each object's rank, read before anything of the page changes; only where an order is held for the page.
  const ranks: DrawRanks = new Map();
  const ordering = [...edits, ...added].some(({ order }) => order !== undefined);
  if (ordering) ownRanks(file, page, count, ranks);
  if (edits.length > 0) {
    const at = file.alloc(16);
    try {
      const count = p.FPDFPage_CountObjects(page);
      for (const edit of edits) {
        if (edit.object >= count) continue;
        const object = p.FPDFPage_GetObject(page, edit.object);
        if (!object || !KINDS[p.FPDFPageObj_GetType(object)]) continue;
        const bounds = boundsOf(file, object, at);
        if (!bounds) continue;
        if (!edit.place || !cuts(edit.place)) {
          found.push({ object, bounds, edit });
          continue;
        }
        // Cut where it stands, before the text edits put objects in and take them out around it.
        if (!p.FPDFPage_RemoveObject(page, object)) continue;
        // Carried through a page of its own, it is another object: its handle may be the reader's again.
        ranks.delete(object);
        const cut = clipped(file, object, ObjectPlace.box(edit.place, bounds));
        if (cut && p.FPDFPage_InsertObjectAtIndex(page, cut, edit.object)) {
          found.push({ object: cut, bounds, edit });
          ranks.set(cut, { own: edit.object });
        } else if (cut) p.FPDFPageObj_Destroy(cut);
      }
    } finally {
      file.free(at);
    }
  }
  if (ordering) forgetTextFragments(file, index, page, ranks);
  applyTextEdits(file, index, page);
  const guarded: GuardedBounds[] = [];
  for (const { object, bounds, edit } of found) {
    if (edit.order !== undefined) ranks.set(object, { own: edit.object, order: edit.order });
    if (!edit.place) {
      ranks.delete(object);
      if (p.FPDFPage_RemoveObject(page, object)) p.FPDFPageObj_Destroy(object);
      continue;
    }
    const picture = p.FPDFPageObj_GetType(object) === OBJECT_IMAGE;
    if (picture && edit.picture) {
      const bytes = pictureBytesOf(file, edit.picture);
      if (!bytes || !putPicture(file, page, object, edit.picture, bytes)) file.picturesMissing += 1;
    }
    if (picture && edit.alt) describe(file, object, edit.alt);
    // A restyled outline may reach past the bounds as read, scaled with the object as it is placed.
    const reach =
      edit.restyle && p.FPDFPageObj_GetType(object) === OBJECT_PATH
        ? restyleShape(file, object, edit.restyle) * scaleOf(edit.place)
        : 0;
    placed(file, object, edit.place, bounds);
    guarded.push(guardedOf(edit.place, bounds, reach));
  }
  guarded.push(...addObjects(file, page, added, { ranks, count }));
  if (ordering) drawInOrder(file, page, ranks, ObjectOrder.textRank(count));
  // document-tools.md "In the file": the sets drawn last, above the page's own content.
  applyHeaderFooters(file, index, page);
  return guarded;
}

/** The edits held for each page, by page index. */
export function heldObjectEdits<T extends { readonly page: number }>(
  edits: readonly T[],
): Map<number, T[]> {
  const held = new Map<number, T[]>();
  for (const edit of edits) {
    const list = held.get(edit.page);
    if (list) list.push(edit);
    else held.set(edit.page, [edit]);
  }
  return held;
}
