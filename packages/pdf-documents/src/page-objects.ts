// A page's pictures and shapes as Editing reaches them (docs/specs/035-pdf-documents/objects.md "Selecting"): each of
// the page's own content objects that is not text, by its index in the page's content, with what it is, the box
// around what it draws and a picture's description; and each picture added, by its own name. And a picture's or a
// shape's edit as the engine draws and writes it: placed, described, put in another picture's place, or deleted.
import type { AddedName } from './added-text-box';
import type { PagePoint } from './engine-contract';
import type { StampPicture } from './custom-stamp';
import type { ObjectBounds, ObjectPlace } from './object-place';
import type { ShapeLook, ShapeRestyle } from './shape-look';
import type { ShapePath } from './shape-path';
import type { ObjectName } from './text-box-entry';

/** What an object is: an image is a picture; a path, a form object or a shading is a shape. */
export type PageObjectKind = 'picture' | 'shape';

/** One of a page's pictures and shapes, in page space. */
export type PageObject = {
  /** Its name: `o:<index>` for one of the file's, its index in the page's content; `n:<id>` for one added. */
  readonly name: ObjectName | AddedName;
  readonly kind: PageObjectKind;
  readonly bounds: ObjectBounds;
  /** A picture's description as the file holds it (objects.md "Pictures": Read back); absent where it has none. */
  readonly alt?: string;
  /** A path's look as the file draws it (objects.md "Shapes": Read); absent for any other object. */
  readonly look?: ShapeLook;
};

/** A page's pictures and shapes in the order its content draws them; `cut` past PDF_PAGE_MAX_OBJECTS_SHOWN. */
export type PageObjects = {
  readonly objects: readonly PageObject[];
  readonly cut: boolean;
  /** How many objects the page's content holds, text among them: the ranks the added stand from (objects.md "Arranging"). */
  readonly count: number;
};

/**
 * A picture or a shape of the file placed as `place` says about its bounds as read, or deleted (`place` null); a
 * picture's description (`alt`), the picture drawn in its place (`picture`, its bytes handed in by its key), and a
 * path's restyle (`restyle`).
 */
export type ObjectEdit = {
  readonly page: number;
  readonly object: number;
  readonly place: ObjectPlace | null;
  readonly alt?: string;
  readonly picture?: StampPicture;
  /** A path's restyle (objects.md "Shapes": Restyle). */
  readonly restyle?: ShapeRestyle;
  /** Its rank in the page's draw order (objects.md "Arranging"). */
  readonly order?: number;
};

/** A picture added to a page: drawn in `box`, placed about it as `place` says, above the page's own content. */
export type AddedPictureEdit = {
  readonly page: number;
  readonly name: AddedName;
  readonly box: ObjectBounds;
  readonly place: ObjectPlace;
  readonly picture: StampPicture;
  readonly alt?: string;
  readonly order?: number;
};

/** A shape added to a page: its outline through `points`, in `look`, placed about `box` as `place` says. */
export type AddedShapeEdit = {
  readonly page: number;
  readonly name: AddedName;
  readonly box: ObjectBounds;
  readonly place: ObjectPlace;
  readonly points: readonly PagePoint[];
  readonly closed: boolean;
  /** Its path over the points, where it is no Shape tool's outline of corners. */
  readonly path?: ShapePath;
  readonly look: ShapeRestyle;
  readonly order?: number;
};

/** A picture or a shape added to a page, drawn above the page's own content. */
export type AddedObjectEdit = AddedPictureEdit | AddedShapeEdit;
