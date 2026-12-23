// What a copy of pictures and shapes takes (docs/specs/035-pdf-documents/objects.md "Arranging": Copy, What travels,
// A shape of the file's own, Copying out of a file that asks not): each object selected as an added picture or shape
// holds it, in the order its page draws them, and each picture's bytes. An added object travels as its entry; a
// picture of the file's own as an added picture in the box around it as read, with its place and description, its
// pixels as the file holds them, or the picture put in its place, held within the limits as Scale down holds it; a
// shape of the file's own as an added shape of its path and look. One coloured by a pattern, or drawn by a form or a
// shading, is left out, as is anything of the file's own where the file asks not to be copied.
import type * as Y from 'yjs';
import { blobKeyOf, type BlobKey } from '@livedoc/document';
import {
  AddedName,
  AddedPicture,
  AddedShape,
  ObjectClipboard,
  ObjectKey,
  ObjectName,
  ObjectPlace,
  type AddedShapeEntry,
  type ClipboardObject,
  type PageInfo,
  type PageObject,
  type PagePictureBytes,
  type ShapeRestyle,
  type StampPicture,
  type StampPictureType,
} from '@livedoc/pdf-documents';
import type { ReadPicture } from './download-pdf';
import type { PictureDrawing } from './custom-stamp-picture';
import { keepPagePicture } from './pdf-page-picture';
import { objectKey, type PdfObjectEdits } from './usePdfObjectEdits';

/** A picture's bytes held as a page's picture is, before its key: its form and size in pixels; null where not kept. */
export type CopyKeep = (bytes: Uint8Array<ArrayBuffer>) => Promise<{
  readonly bytes: Uint8Array<ArrayBuffer>;
  readonly picture: {
    readonly type: StampPictureType;
    readonly width: number;
    readonly height: number;
  };
} | null>;

/** What a copy reads from: the open file's live changes, its edits as drawn, its pictures and how bytes are kept. */
export type ObjectCopySource = {
  readonly doc: Y.Doc;
  readonly pageName: PageInfo['name'];
  readonly page: number;
  readonly edits: Pick<PdfObjectEdits, 'places' | 'alts' | 'pictures' | 'restyles'>;
  /** Whether the file allows its content to be copied. */
  readonly mayCopy: boolean;
  readonly readPicture: ReadPicture;
  /** A picture of the file's own, by its index in the page's content, as the file holds it. */
  readonly filePicture: (page: number, index: number) => Promise<PagePictureBytes | null>;
  /** A shape of the file's own, by its index in the page's content, as an added shape. */
  readonly fileShape: (page: number, index: number) => Promise<AddedShapeEntry | null>;
  /** A picture's pixels as a PNG. */
  readonly encodePng: (
    picture: Extract<PagePictureBytes, { type: 'rgba' }>,
  ) => Promise<Uint8Array<ArrayBuffer>>;
  readonly keep: CopyKeep;
};

/** What a copy took: the objects in their order, each picture's bytes, and the keys the document holds already. */
export type ObjectCopy = {
  readonly objects: readonly ClipboardObject[];
  readonly pictures: ReadonlyMap<BlobKey, Uint8Array<ArrayBuffer>>;
  /** The pictures already kept for the document copied from: a paste there sends none of them again. */
  readonly stored: ReadonlySet<BlobKey>;
  /** The objects of the page it took: what a cut deletes. */
  readonly from: readonly PageObject[];
};

/**
 * Whether a copy takes `object`: an added one always; where the file allows copying, a picture of its own, and a path
 * of its own in plain colours, which alone has a look.
 */
export function copyTakes(object: PageObject, mayCopy: boolean): boolean {
  if (AddedName.parse(object.name)) return true;
  if (!mayCopy) return false;
  return object.kind === 'picture' || (object.look !== undefined && object.look.fill !== 'pattern');
}

/**
 * The copy of `objects`, selected on the source's page, in the order `rankOf` gives them; null where a picture's bytes
 * are not read. Throws nothing: a failure is a null, for the caller to say.
 */
export async function copyObjects(
  source: ObjectCopySource,
  objects: readonly PageObject[],
  rankOf: (object: PageObject) => number,
): Promise<ObjectCopy | null> {
  const taken = objects
    .filter((object) => copyTakes(object, source.mayCopy))
    .sort((a, b) => rankOf(a) - rankOf(b));
  const pictures = new Map<BlobKey, Uint8Array<ArrayBuffer>>();
  const stored = new Set<BlobKey>();
  const kept: ClipboardObject[] = [];
  const from: PageObject[] = [];
  /** A picture the document holds already, its bytes read by its key. */
  const storedPicture = async (picture: StampPicture) => {
    if (!pictures.has(picture.key))
      pictures.set(picture.key, await source.readPicture(picture.key));
    stored.add(picture.key);
  };
  try {
    for (const object of taken) {
      const copied = await copyOne(source, object, storedPicture, pictures);
      if (copied) {
        kept.push(copied);
        from.push(object);
      }
      // A shape past an added shape's limits is left out; a picture not read ends the copy.
      else if (object.kind === 'picture') return null;
    }
  } catch {
    return null;
  }
  return { objects: kept, pictures, stored, from };
}

/** What a person's restyle sets over a shape of the file's own: a width or a style draws the outline it had none of. */
function restyledCopy(shape: AddedShapeEntry, restyle: ShapeRestyle = {}): ShapeRestyle {
  const { stroke, lineWidth, lineStyle } = restyle;
  const outlined = lineWidth !== undefined || lineStyle !== undefined;
  return shape.stroke === 'none' && stroke === undefined && outlined
    ? { stroke: '#000000', ...restyle }
    : restyle;
}

async function copyOne(
  source: ObjectCopySource,
  object: PageObject,
  storedPicture: (picture: StampPicture) => Promise<void>,
  pictures: Map<BlobKey, Uint8Array<ArrayBuffer>>,
): Promise<ClipboardObject | null> {
  const { doc, pageName, page, edits } = source;
  if (AddedName.parse(object.name)) {
    const held = doc.getMap<Y.Map<unknown>>('objects').get(ObjectKey.of(pageName, object.name));
    const entry = ObjectClipboard.object(held?.toJSON());
    if (entry?.kind === 'picture') await storedPicture(entry.picture);
    return entry;
  }
  const key = objectKey(page, object.name);
  const alt = edits.alts.get(key) ?? object.alt ?? '';
  const place = edits.places.get(key) ?? {};
  const name = ObjectName.parse(object.name);
  if (object.kind === 'shape') {
    const shape = name ? await source.fileShape(page, ObjectName.index(name)) : null;
    const box = shape && AddedShape.parse(shape)?.box;
    if (!shape || !box) return null;
    // A person's changes over it: its look, and its place, which is about the box around its outline from here on.
    return {
      ...shape,
      ...restyledCopy(shape, edits.restyles.get(key)),
      ...ObjectPlace.about(place, object.bounds, box),
    };
  }
  const replaced = edits.pictures.get(key);
  if (replaced) {
    await storedPicture(replaced);
    return { ...AddedPicture.of(replaced, object.bounds, alt), ...place };
  }
  const held = name ? await source.filePicture(page, ObjectName.index(name)) : null;
  if (!held) return null;
  const bytes = held.type === 'image/jpeg' ? held.bytes : await source.encodePng(held);
  const kept = await source.keep(bytes);
  if (!kept) return null;
  const pictureKey = await blobKeyOf(kept.bytes);
  pictures.set(pictureKey, kept.bytes);
  return { ...AddedPicture.of({ key: pictureKey, ...kept.picture }, object.bounds, alt), ...place };
}

/** A picture copied held as a page's picture is, drawn smaller where it is past the limits, as Scale down draws it. */
export const pageCopyKeep =
  <Held>(drawing: () => PictureDrawing<Held>): CopyKeep =>
  async (bytes) => {
    const kept = await keepPagePicture(bytes, drawing(), true);
    return kept.ok ? { bytes: kept.bytes, picture: kept.picture } : null;
  };
