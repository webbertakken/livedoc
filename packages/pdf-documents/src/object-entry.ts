// A picture's or a shape's entry of the file's own (docs/specs/035-pdf-documents/live-editing-and-storage.md "The
// layout": A placed picture or shape): its place, and for a picture its description and the picture it was replaced
// by. Pure; plain values, checked as they arrive from other people's browsers.
import { ObjectAlt } from './added-picture';
import { CustomStamp, type StampPicture } from './custom-stamp';
import { ObjectPlace } from './object-place';
import { PDF_PICTURE_MAX_SIDE_PX } from './limits';

/** An object's entry as read: its place, its description, and the picture drawn in its place. */
export type ObjectEntryRead = {
  readonly place: ObjectPlace;
  readonly alt?: string;
  readonly picture?: StampPicture;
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
    if (alt === null || picture === null) return null;
    return { place, ...(alt ? { alt } : {}), ...(picture ? { picture } : {}) };
  },
} as const;
