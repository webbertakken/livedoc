// A live document whose writing is these gallery pictures, a paragraph each, for tests of what holds an image
// (docs/specs/009-elements/images.md "What holds an image").
import * as Y from 'yjs';
import { MEDIA_MAP, PARAGRAPH, PICTURE } from '../live/live-names';
import { TextDocumentState } from '../text-document-state';

export function showGalleryPictures(doc: Y.Doc, images: readonly string[]): void {
  const media = doc.getMap<unknown>(MEDIA_MAP);
  const body = TextDocumentState.body(doc);
  const paragraphs = images.map((image) => {
    const picture = new Y.XmlElement(PICTURE);
    picture.setAttribute('media', image);
    const paragraph = new Y.XmlElement(PARAGRAPH);
    paragraph.insert(0, [picture]);
    return paragraph;
  });
  doc.transact(() => {
    for (const image of images)
      if (!media.has(image)) media.set(image, { mediaType: 'image/png', image });
    body.delete(0, body.length);
    body.insert(0, [...paragraphs, new Y.XmlElement(PARAGRAPH)]);
  });
}
