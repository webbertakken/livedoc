// The published profile picture a reader is given (docs/specs/014-identity/profile-picture.md §5): a verified account
// sees it, and anybody else, a share-link visitor above all, is never sent its address. Every answer that carries a
// person's picture passes them through here; openapi/guest-reads.test.ts walks every published read for one that did
// not.
import type { RouteContext } from './routes/context';

export type PictureReader = Pick<RouteContext, 'verifiedAccountId'>;

export function seesPictures(reader: PictureReader): boolean {
  return reader.verifiedAccountId !== null;
}

/** `person` as `reader` may see them: their picture, or null in its place. */
export function withPictureFor<T extends { pictureUrl: string | null }>(
  reader: PictureReader,
  person: T,
): T {
  return seesPictures(reader) ? person : { ...person, pictureUrl: null };
}
