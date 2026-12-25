// docs/specs/035-pdf-documents/objects.md "Pictures": what of a chosen picture goes into the PDF.
import {
  gif,
  gifFrame,
  phonePhoto,
  PLACE,
  png,
  pngChunk,
  toldBy,
} from '@livedoc/api-schema/testing-photos';
import { asciiBytes } from '@livedoc/api-schema/image-bytes';
import { describe, expect, it } from 'vitest';
import { keepPicture, type PictureDrawing } from './custom-stamp-picture';
import { ownPictureBytes } from './own-picture';
import { keepPagePicture } from './pdf-page-picture';

const DRAWN = Uint8Array.from(asciiBytes('drawn upright'));
/** A browser that reads every picture as 24 by 16 and writes what it draws as DRAWN. */
const drawing: PictureDrawing<null> = {
  read: async () => ({ width: 24, height: 16, held: null }),
  encode: async () => DRAWN,
  page: async () => null,
};
const noted = png(pngChunk('tEXt', asciiBytes(PLACE)));

describe('a picture put into a PDF', () => {
  it.each([
    ['photo', 'jpeg', phonePhoto()],
    ['PNG', 'png', noted],
  ] as const)('is its %s with the picture alone, wherever it is put', async (_, source, bytes) => {
    expect(toldBy(bytes)).not.toEqual([]);
    const own = (await ownPictureBytes(source, bytes))!;
    expect(toldBy(own)).toEqual([]);

    const onPage = await keepPagePicture(bytes, drawing);
    expect(onPage).toEqual({
      ok: true,
      bytes: own,
      picture: { type: source, width: 24, height: 16 },
    });
    // A picture field's, a signature's and a stamp's.
    const inField = await keepPicture(bytes, drawing);
    expect(inField).toMatchObject({ ok: true, picture: { bytes: own, scaled: false } });
  });

  it('is drawn upright once where only its camera says how it was held', async () => {
    const turned = phonePhoto(6);
    expect(await ownPictureBytes('jpeg', turned)).toBeNull();
    expect(await keepPagePicture(turned, drawing)).toMatchObject({
      ok: true,
      bytes: DRAWN,
      picture: { type: 'jpeg', width: 24, height: 16 },
    });
    expect(await keepPicture(turned, drawing)).toMatchObject({
      ok: true,
      picture: { bytes: DRAWN, type: 'jpeg', scaled: false },
    });
  });

  it('is drawn where a PDF holds no such form', async () => {
    expect(await ownPictureBytes('gif', gif(gifFrame))).toBeNull();
  });
});
