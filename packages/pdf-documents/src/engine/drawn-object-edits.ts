// A page's pictures and shapes as Editing reads and changes them (docs/specs/035-pdf-documents/objects.md "Selecting",
// "Placing"): each of the page's own content objects that is not text, and the edits held for the page applied as it
// is drawn or written. An edit names an object by its index in the page as the file has it, so every object is found
// before anything of the page changes: the text edits' own objects put in and taken out after, then each object
// placed, its clip with it, or taken out. Nothing is written to the page's content here.
import type { GuardedBounds } from '../edit-guard';
import { ObjectPlace, type ObjectBounds } from '../object-place';
import { PDF_PAGE_MAX_OBJECTS_SHOWN } from '../limits';
import type { ObjectEdit, PageObject, PageObjectKind, PageObjects } from '../page-objects';
import { applyTextEdits } from './drawn-text-edits';
import type { ReaderFile } from './reader-file';

// FPDF_PAGEOBJ_PATH, FPDF_PAGEOBJ_IMAGE, FPDF_PAGEOBJ_SHADING and FPDF_PAGEOBJ_FORM.
const KINDS: Readonly<Record<number, PageObjectKind>> = {
  2: 'shape',
  3: 'picture',
  4: 'shape',
  5: 'shape',
};
const OBJECT_PATH = 2;

/** The box around what an object draws, as the reader reckons it; null where it gives none. */
function boundsOf(file: ReaderFile, object: number, at: number): ObjectBounds | null {
  if (!file.p.FPDFPageObj_GetBounds(object, at, at + 4, at + 8, at + 12)) return null;
  const [left, bottom, right, top] = [0, 4, 8, 12].map((offset) =>
    file.held(file.runtime.getValue(at + offset, 'float')),
  ) as [number, number, number, number];
  return right >= left && top >= bottom ? [left, bottom, right, top] : null;
}

/** Whether a path draws anything: one neither filled nor stroked only clips. */
function draws(file: ReaderFile, object: number, at: number): boolean {
  if (file.p.FPDFPageObj_GetType(object) !== OBJECT_PATH) return true;
  if (!file.p.FPDFPath_GetDrawMode(object, at, at + 4)) return false;
  return file.runtime.getValue(at, 'i32') !== 0 || file.runtime.getValue(at + 4, 'i32') !== 0;
}

/** The page's pictures and shapes, as the file has them, at most `most`. */
export function readPageObjects(
  file: ReaderFile,
  index: number,
  most = PDF_PAGE_MAX_OBJECTS_SHOWN,
): PageObjects | null {
  const { p } = file;
  return file.withPage(index, (page) => {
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
          return { objects, cut: true };
        }
        objects.push({ index: object, kind, bounds });
      }
      return { objects, cut: false };
    } finally {
      file.free(at);
    }
  });
}

/** An object found for its edit before the page changes, with its bounds as read. */
type Found = { object: number; bounds: ObjectBounds; place: ObjectPlace | null };

/**
 * The page loaded as `page` changed for drawing by the edits held for it: its pictures and shapes found, the text
 * edits applied, then each placed or taken out. Answers where each object placed now stands, for the guards; an edit
 * whose object is not there, or is text, is not applied.
 */
export function applyPageEdits(file: ReaderFile, index: number, page: number): GuardedBounds[] {
  const edits = file.objectEdits.get(index) ?? [];
  const { p } = file;
  const found: Found[] = [];
  if (edits.length > 0) {
    const at = file.alloc(16);
    try {
      const count = p.FPDFPage_CountObjects(page);
      for (const edit of edits) {
        if (edit.object >= count) continue;
        const object = p.FPDFPage_GetObject(page, edit.object);
        if (!object || !KINDS[p.FPDFPageObj_GetType(object)]) continue;
        const bounds = boundsOf(file, object, at);
        if (bounds) found.push({ object, bounds, place: edit.place });
      }
    } finally {
      file.free(at);
    }
  }
  applyTextEdits(file, index, page);
  const placed: GuardedBounds[] = [];
  for (const { object, bounds, place } of found) {
    if (!place) {
      if (p.FPDFPage_RemoveObject(page, object)) p.FPDFPageObj_Destroy(object);
      continue;
    }
    const [a, b, c, d, e, f] = ObjectPlace.matrix(place, bounds);
    p.FPDFPageObj_Transform(object, a, b, c, d, e, f);
    // A clip is held in page space: it goes where its object goes, or the object is cut away where it went.
    p.FPDFPageObj_TransformClipPath(object, a, b, c, d, e, f);
    const corners = ObjectPlace.corners(place, bounds);
    const xs = corners.map(({ x }) => x);
    const ys = corners.map(({ y }) => y);
    placed.push({
      left: Math.min(...xs),
      bottom: Math.min(...ys),
      right: Math.max(...xs),
      top: Math.max(...ys),
      angle: 0,
    });
  }
  return placed;
}

/** The edits held for each page, by page index. */
export function heldObjectEdits(edits: readonly ObjectEdit[]): Map<number, ObjectEdit[]> {
  const held = new Map<number, ObjectEdit[]>();
  for (const edit of edits) {
    const list = held.get(edit.page);
    if (list) list.push(edit);
    else held.set(edit.page, [edit]);
  }
  return held;
}
