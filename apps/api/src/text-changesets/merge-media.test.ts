// docs/specs/027-repositories/native-files.md "A text document", both moved: a picture the file added goes to the
// owner's gallery as File › Open puts one; a picture the base already holds keeps its bytes.
import { TextDocument, type Picture } from '@livedoc/text-documents';
import { describe, expect, it, vi } from 'vitest';
import type { Env } from '../types';

const { mediaIntoGallery } = vi.hoisted(() => ({ mediaIntoGallery: vi.fn() }));
vi.mock('../text-documents/gallery-media', () => ({ mediaIntoGallery }));

import { newPicturesIntoGallery } from './merge-media';

const picture = (media: string): Picture => ({
  type: 'picture',
  media,
  width: 1,
  height: 1,
  props: {},
});
const bytes = (seed: number) => new Uint8Array([0x89, 0x50, seed]);

function withPictures(media: Record<string, Uint8Array>): TextDocument {
  const blank = TextDocument.blank({ format: 'odf' });
  return {
    ...blank,
    media: Object.fromEntries(
      Object.entries(media).map(([k, b]) => [k, { mediaType: 'image/png' as const, bytes: b }]),
    ),
    body: [
      { type: 'paragraph', style: 'Standard', props: {}, inlines: Object.keys(media).map(picture) },
    ],
  };
}

const env = {} as Env;

describe('newPicturesIntoGallery', () => {
  it('puts only the pictures the base does not hold in the gallery', async () => {
    mediaIntoGallery.mockImplementation(async (_env: Env, _owner: string, doc: TextDocument) => ({
      document: {
        ...doc,
        media: Object.fromEntries(
          Object.keys(doc.media ?? {}).map((k) => [
            k,
            { mediaType: 'image/png', image: `img-${k}` },
          ]),
        ),
      },
      gallery: Object.keys(doc.media ?? {}).length,
      kept: {},
    }));
    const base = withPictures({ a: bytes(1) });
    const file = withPictures({ x: bytes(1), y: bytes(2) });
    const merged = await newPicturesIntoGallery(env, 'owner', file, base);
    const sent = mediaIntoGallery.mock.calls[0]![2] as TextDocument;
    expect(Object.keys(sent.media ?? {})).toEqual(['y']);
    expect(merged.media).toEqual({
      x: { mediaType: 'image/png', bytes: bytes(1) },
      y: { mediaType: 'image/png', image: 'img-y' },
    });
  });

  it('leaves a file with no new picture as it is', async () => {
    mediaIntoGallery.mockClear();
    const base = withPictures({ a: bytes(1) });
    const file = withPictures({ b: bytes(1) });
    expect(await newPicturesIntoGallery(env, 'owner', file, base)).toBe(file);
    expect(mediaIntoGallery).not.toHaveBeenCalled();
  });
});
