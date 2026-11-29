// A merged file's new pictures (docs/specs/027-repositories/native-files.md "A text document", both moved: Objects in
// a line): each picture whose image the base does not hold is put in the owner's gallery, as File › Open puts one; the
// rest keep their bytes, for the merge to find among the pictures LiveDoc already holds.
import { mediaIdentity, type TextDocument } from '@livedoc/text-documents';
import type { Env } from '../types';
import { mediaIntoGallery } from '../text-documents/gallery-media';

export async function newPicturesIntoGallery(
  env: Env,
  ownerId: string,
  file: TextDocument,
  base: TextDocument | null,
): Promise<TextDocument> {
  const known = new Set(Object.values(base?.media ?? {}).map(mediaIdentity));
  const fresh = Object.fromEntries(
    Object.entries(file.media ?? {}).filter(([, m]) => !known.has(mediaIdentity(m))),
  );
  if (Object.keys(fresh).length === 0) return file;
  const imported = await mediaIntoGallery(env, ownerId, { ...file, media: fresh });
  const kept = Object.values(imported.kept).reduce((n, c) => n + c, 0);
  console.info(
    `[text-changeset] merge-media new=${Object.keys(fresh).length} gallery=${imported.gallery} kept=${kept}`,
  );
  return { ...file, media: { ...file.media, ...imported.document.media } };
}
