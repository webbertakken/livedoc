// A picture's or a shape's entry of the file's own (docs/specs/035-pdf-documents/live-editing-and-storage.md "The
// layout": A placed picture or shape): its place, and for a picture its description and the picture it was replaced
// by, and for a path its restyle. Pure; plain values, checked as they arrive from other people's browsers.
import { ObjectAlt } from './added-picture';
import { CustomStamp, type StampPicture } from './custom-stamp';
import { ObjectOrder } from './object-order';
import { ObjectPlace } from './object-place';
import { PDF_PICTURE_MAX_SIDE_PX } from './limits';
import { ShapeLook, type ShapeRestyle } from './shape-look';

/** An object's entry as read: its place, its description, and the picture drawn in its place. */
export type ObjectEntryRead = {
  readonly place: ObjectPlace;
  readonly alt?: string;
  readonly picture?: StampPicture;
  readonly restyle?: ShapeRestyle;
  /** Its rank in the page's draw order (objects.md "Arranging"). */
  readonly order?: number;
};

export const ObjectEntry = {
  /** An object's entry; null where it is no object's, or a property is outside its limits or malformed. */
  parse: (value: unknown): ObjectEntryRead | null => {
    const place = ObjectPlace.parse(value);
    if (!place) return null;
    const { alt: held, picture: replaced } = value as { alt?: unknown; picture?: unknown };
    const alt = ObjectAlt.parse(held);
    const picture =
      replaced === undefined ? undefined : CustomStamp.picture(replaced, PDF_PICTURE_MAX_SIDE_PX);
    const restyle = ShapeLook.parse(value as Record<string, unknown>);
    const order = ObjectOrder.parse((value as { order?: unknown }).order);
    if (alt === null || picture === null || restyle === null || order === null) return null;
    return {
      place,
      ...(alt ? { alt } : {}),
      ...(picture ? { picture } : {}),
      ...(ShapeLook.isNone(restyle) ? {} : { restyle }),
      ...(order === undefined ? {} : { order }),
    };
  },
} as const;
