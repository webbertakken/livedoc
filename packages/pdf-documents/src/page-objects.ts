// A page's pictures and shapes as Editing reaches them (docs/specs/035-pdf-documents/objects.md "Selecting"): each of
// the page's own content objects that is not text, by its index in the page's content, with what it is and the box
// around what it draws. And a picture's or a shape's edit as the engine draws and writes it: placed, or deleted.
import type { ObjectBounds, ObjectPlace } from './object-place';

/** What an object is: an image is a picture; a path, a form object or a shading is a shape. */
export type PageObjectKind = 'picture' | 'shape';

/** One of a page's pictures and shapes, in page space. */
export type PageObject = {
  /** Its index in the page's content: its object name is `o:<index>`. */
  readonly index: number;
  readonly kind: PageObjectKind;
  readonly bounds: ObjectBounds;
};

/** A page's pictures and shapes in the order its content draws them; `cut` past PDF_PAGE_MAX_OBJECTS_SHOWN. */
export type PageObjects = { readonly objects: readonly PageObject[]; readonly cut: boolean };

/** A picture or a shape placed as `place` says about its bounds as read, or deleted (`place` null). */
export type ObjectEdit = {
  readonly page: number;
  readonly object: number;
  readonly place: ObjectPlace | null;
};
