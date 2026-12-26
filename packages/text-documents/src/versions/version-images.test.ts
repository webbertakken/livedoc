// docs/specs/009-elements/images.md "What holds an image": what a version shows, read from the state that holds it.
import * as Y from 'yjs';
import { describe, expect, it } from 'vitest';
import type { TextDocument } from '../model/text-document';
import { writeLiveDocument } from '../live/live-write';
import { CONSTRUCTS } from '../testing/constructs';
import { TextDocumentState } from '../text-document-state';
import { galleryImagesAtVersions } from './version-images';
import { restoreUpdate, versionDocument } from './version-restore';

/** The construct with each of its media a gallery image, `<construct>-<n>`. */
function fromGallery(name: string): TextDocument {
  const model = CONSTRUCTS[name]!('ooxml');
  const media = Object.keys(model.media ?? {}).map((key, i) => [
    key,
    { mediaType: 'image/png' as const, image: `${name}-${i}` },
  ]);
  return { ...model, media: Object.fromEntries(media) };
}

/** A room's log: each edit made in a browser of its own, stored as the update it sent. */
function room() {
  const log: Uint8Array[] = [];
  return {
    log,
    edit: (change: (doc: Y.Doc) => void) => {
      const doc = TextDocumentState.load(log);
      const before = Y.encodeStateVector(doc);
      change(doc);
      log.push(Y.encodeStateAsUpdate(doc, before));
    },
    version: () => Y.encodeSnapshot(Y.snapshot(TextDocumentState.load(log))),
  };
}

const emptied = (doc: Y.Doc) => TextDocumentState.replaceBody(doc, [{ text: 'All gone' }]);

describe('galleryImagesAtVersions', () => {
  it('answers, for every construct and at every version, what the document drawn at it shows', () => {
    const r = room();
    const versions = [r.version()];
    for (const name of Object.keys(CONSTRUCTS)) {
      r.edit((doc) => writeLiveDocument(doc, fromGallery(name)));
      versions.push(r.version());
    }
    const drawn = versions.map((v) =>
      TextDocumentState.galleryImages(versionDocument(r.log, v)).sort(),
    );

    expect(galleryImagesAtVersions(r.log, versions).map((ids) => ids.sort())).toEqual(drawn);
    expect(drawn.flat()).toContain('pictures-0');
    expect(drawn.flat()).toContain('imageWatermark-0');
  });

  it('keeps what a version showed after it is taken out, and not what came after it', () => {
    const r = room();
    r.edit((doc) => writeLiveDocument(doc, fromGallery('pictures')));
    const before = r.version();
    const shown = TextDocumentState.galleryImages(TextDocumentState.load(r.log)).sort();
    r.edit(emptied);
    const without = r.version();
    r.edit((doc) => writeLiveDocument(doc, fromGallery('imageWatermark')));

    const [first, second] = galleryImagesAtVersions(r.log, [before, without]);

    expect(first!.sort()).toEqual(shown);
    expect(second!.length).toBeLessThan(shown.length);
    expect(second).not.toContain('imageWatermark-0');
  });

  it('reads a picture that a restore wrote again', () => {
    const r = room();
    r.edit((doc) => writeLiveDocument(doc, fromGallery('pictures')));
    const before = r.version();
    r.edit(emptied);
    r.log.push(restoreUpdate(r.log, before)!);

    const [again] = galleryImagesAtVersions(r.log, [r.version()]);

    expect(again!.sort()).toEqual(galleryImagesAtVersions(r.log, [before])[0]!.sort());
  });

  it('reads nothing where the state names no gallery image', () => {
    const r = room();
    r.edit(emptied);

    expect(galleryImagesAtVersions(r.log, [r.version()])).toEqual([[]]);
  });
});
