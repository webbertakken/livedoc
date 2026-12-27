// Where a document's snapshots lie in the images bucket (docs/specs/006-document/document-snapshots.md): one module
// for every path that writes, reads or deletes them, so the key shape lives in exactly one place. Pure.
import { THUMBNAIL_SIDE_PX, type ThumbnailSize } from '@livedoc/api-schema';
import { APPEARANCES, type Appearance } from '@livedoc/document';

// R2 object key for a document's cached SVG snapshot (docs/specs/006-document/document-snapshots.md): as stored,
// or drawn in one appearance's half for the Explorer.
export function thumbnailKey(documentId: string, appearance?: Appearance): string {
  return appearance ? `thumb/${documentId}/${appearance}` : `thumb/${documentId}`;
}

/** The snapshot's picture an Explorer surface shows (document-snapshots.md "Pictures"): a half, in one size. */
export function thumbnailPictureKey(
  documentId: string,
  appearance: Appearance,
  size: ThumbnailSize,
): string {
  return `${thumbnailKey(documentId, appearance)}/${size}`;
}

/** A browser's thumbnail's own words for the save it was sent at and the tab it shows. */
export const BROWSER_THUMBNAIL_SENT_AT = 'savedAt';
export const BROWSER_THUMBNAIL_TAB = 'tab';

// The first page of a PDF document as a browser drew it (docs/specs/035-pdf-documents/live-editing-and-storage.md "A
// browser's thumbnail"): the picture the snapshots of a PDF tab are drawn from, kept apart from them.
export function browserThumbnailKey(documentId: string): string {
  return `thumb/${documentId}/browser`;
}

// The share card a link preview shows (docs/specs/013-workspace/share-link-previews.md): the first-tab snapshot drawn
// as a 1200 x 630 PNG.
export function shareCardKey(documentId: string): string {
  return `og/${documentId}`;
}

const SIZES = Object.keys(THUMBNAIL_SIDE_PX) as ThumbnailSize[];

// Every cached snapshot a document can have, for the paths that delete it.
export function snapshotKeys(documentId: string): string[] {
  return [
    thumbnailKey(documentId),
    ...APPEARANCES.flatMap((a) => [
      thumbnailKey(documentId, a),
      ...SIZES.map((size) => thumbnailPictureKey(documentId, a, size)),
    ]),
    shareCardKey(documentId),
    browserThumbnailKey(documentId),
  ];
}
