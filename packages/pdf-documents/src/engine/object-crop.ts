// A crop as the reader draws and writes it (docs/specs/035-pdf-documents/objects.md "Pictures": Crop, In the file): a
// clip around an object, its rectangle where what the crop leaves stood as read, the object's own clip kept. The
// reader sets no clip on one object; it clips a page's content only, by writing the clip into the page's content. So
// the object is carried through a page of its own, added at the end of the file: drawn there, its content clipped,
// read again with the clip on it, and taken back off before that page is deleted. The object's bytes are untouched.
// And the box around a clip, which cuts an object's bounds as read.
import type { ObjectBounds } from '../object-place';
import type { ReaderFile } from './reader-file';

// A segment's point as the reader writes it: two floats.
const POINT_BYTES = 8;

/**
 * The object `object`, on no page, clipped to `box` in page space as it stands: the clipped object, now the
 * caller's; or `object` as it was where the reader does not take the page that clips it. 0 where the object was lost
 * on the way, which a rewrite's guard then refuses.
 */
export function clipped(file: ReaderFile, object: number, box: ObjectBounds): number {
  const { p, doc } = file;
  const at = p.FPDF_GetPageCount(doc);
  const scratch = p.FPDFPage_New(doc, at, 1, 1);
  if (!scratch) return object;
  p.FPDFPage_InsertObject(scratch, object);
  const written = p.FPDFPage_GenerateContent(scratch);
  const [left, bottom, right, top] = box;
  const clip = written ? p.FPDF_CreateClipPath(left, bottom, right, top) : 0;
  if (clip) {
    p.FPDFPage_InsertClipPath(scratch, clip);
    p.FPDF_DestroyClipPath(clip);
  }
  p.FPDF_ClosePage(scratch);
  // Read again, the page's one object carries the clip its content now opens with.
  const again = p.FPDF_LoadPage(doc, at);
  let taken = 0;
  if (again) {
    const read = p.FPDFPage_CountObjects(again) === 1 ? p.FPDFPage_GetObject(again, 0) : 0;
    if (read && p.FPDFPage_RemoveObject(again, read)) taken = read;
    p.FPDF_ClosePage(again);
  }
  p.FPDFPage_Delete(doc, at);
  return taken;
}

/** The box around an object's clip in page space: null where it has none; empty where its clip leaves nothing. */
export function clipBoxOf(file: ReaderFile, object: number): ObjectBounds | null {
  const { p } = file;
  const clip = p.FPDFPageObj_GetClipPath(object);
  const paths = clip ? p.FPDFClipPath_CountPaths(clip) : 0;
  if (paths <= 0) return null;
  const point = file.alloc(POINT_BYTES);
  try {
    let box: [number, number, number, number] = [-Infinity, -Infinity, Infinity, Infinity];
    // Each path clips what the others leave: the box is around what all of them leave.
    for (let path = 0; path < paths; path += 1) {
      const segments = p.FPDFClipPath_CountPathSegments(clip, path);
      const xs: number[] = [];
      const ys: number[] = [];
      for (let segment = 0; segment < segments; segment += 1) {
        const handle = p.FPDFClipPath_GetPathSegment(clip, path, segment);
        if (!handle || !p.FPDFPathSegment_GetPoint(handle, point, point + 4)) continue;
        xs.push(file.held(file.runtime.getValue(point, 'float')));
        ys.push(file.held(file.runtime.getValue(point + 4, 'float')));
      }
      if (xs.length === 0) return [0, 0, 0, 0];
      box = [
        Math.max(box[0], Math.min(...xs)),
        Math.max(box[1], Math.min(...ys)),
        Math.min(box[2], Math.max(...xs)),
        Math.min(box[3], Math.max(...ys)),
      ];
    }
    return box;
  } finally {
    file.free(point);
  }
}
