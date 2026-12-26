// The gallery images a text document shows at its versions (docs/specs/009-elements/images.md "What holds an image"),
// read for any number of versions from one load of the state: a picture, a watermark and the media they name are each
// there at a version when it had written them and had not deleted them. What a version shows is what `liveGalleryImages`
// reads of the document drawn at it; the words are left out of the load, so a long history costs its structure alone.
import * as Y from 'yjs';
import { watermarkMediaOf } from '../live/live-media';
import { DOCUMENT_MAP, MEDIA_MAP, PICTURE } from '../live/live-names';
import { TextDocumentState } from '../text-document-state';

type Written = { readonly client: number; readonly clock: number };
/** Something naming a media, and the elements it stands in: a deleted one takes with it what another wrote inside. */
type Holder = Written & { readonly media: string; readonly inside: readonly Written[] };
type Entry = Written & { readonly media: string; readonly image: string };

const galleryImageOf = (value: unknown): string | null => {
  const { image, bytes } = (value ?? {}) as { image?: unknown; bytes?: unknown };
  return typeof image === 'string' && image.length > 0 && !(bytes instanceof Uint8Array)
    ? image
    : null;
};

function elementsAround(element: Y.XmlElement): Written[] {
  const around: Written[] = [];
  for (let item = element._item; item; item = (item.parent as Y.AbstractType<unknown>)._item)
    around.push(item.id);
  return around;
}

/** The state without its words, and whether any value in it names a gallery image at all. */
function withoutWords(state: Uint8Array): { update: Uint8Array; namesImages: boolean } {
  let namesImages = false;
  const update = Y.convertUpdateFormat(
    state,
    (struct) => {
      if (!(struct instanceof Y.Item)) return struct;
      if (struct.content instanceof Y.ContentString)
        struct.content = new Y.ContentDeleted(struct.length);
      else if (struct.content instanceof Y.ContentAny)
        namesImages ||= struct.content.getContent().some((value) => galleryImageOf(value) !== null);
      return struct;
    },
    Y.UpdateDecoderV1,
    Y.UpdateEncoderV1,
  );
  return { update, namesImages };
}

/** Everything the state ever wrote that names a media, and every media entry that is a gallery image. */
function writtenPictures(update: Uint8Array): { holders: Holder[]; entries: Entry[] } {
  const doc = new Y.Doc({ gc: false });
  // Typed before the state arrives, so an entry's parent is the map itself.
  const media = doc.getMap<unknown>(MEDIA_MAP);
  const settings = doc.getMap<unknown>(DOCUMENT_MAP);
  Y.applyUpdate(doc, update);
  const holders: Holder[] = [];
  const entries: Entry[] = [];
  for (const [client, structs] of doc.store.clients)
    for (const struct of structs) {
      if (!(struct instanceof Y.Item) || struct.parentSub === null) continue;
      const { parent, parentSub } = struct;
      const picture =
        parent instanceof Y.XmlElement && parent.nodeName === PICTURE
          ? (parent as Y.XmlElement)
          : null;
      struct.content.getContent().forEach((value: unknown, offset: number) => {
        const at = { client, clock: struct.id.clock + offset };
        if (parent === media) {
          const image = galleryImageOf(value);
          if (image !== null) entries.push({ ...at, media: parentSub, image });
        } else if (picture && parentSub === 'media' && typeof value === 'string')
          holders.push({ ...at, media: value, inside: elementsAround(picture) });
        else if (parent === settings && parentSub === 'watermark') {
          const named = watermarkMediaOf(value);
          if (named !== null) holders.push({ ...at, media: named, inside: [] });
        }
      });
    }
  doc.destroy();
  return { holders, entries };
}

/** The gallery images the document shows at each version (encoded snapshots), in the versions' order. */
export function galleryImagesAtVersions(
  stateUpdates: readonly Uint8Array[],
  encodedVersions: readonly Uint8Array[],
): string[][] {
  const { update, namesImages } = withoutWords(TextDocumentState.merge(stateUpdates));
  if (!namesImages) return encodedVersions.map(() => []);
  const { holders, entries } = writtenPictures(update);
  return encodedVersions.map((encoded) => {
    const version = Y.decodeSnapshot(encoded);
    const shown = ({ client, clock }: Written) =>
      clock < (version.sv.get(client) ?? 0) && !Y.isDeleted(version.ds, Y.createID(client, clock));
    const held = new Set(
      holders.filter((h) => shown(h) && h.inside.every(shown)).map((holder) => holder.media),
    );
    return [
      ...new Set(
        entries.filter((entry) => held.has(entry.media) && shown(entry)).map((e) => e.image),
      ),
    ];
  });
}
