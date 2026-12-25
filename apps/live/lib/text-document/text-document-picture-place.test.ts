// @vitest-environment jsdom
// docs/specs/034-text-documents/objects.md "Inserting": a file is stored in the gallery, or keeps its bytes where the
// gallery cannot hold it (images_unavailable, This Browser); any other refusal places nothing and says why.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EditorState, TextSelection } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { ySyncPluginKey } from 'y-prosemirror';
import { phonePhoto, pngMeasuring, toldBy } from '@livedoc/api-schema/testing-photos';
import { mediaKeyOf } from '@livedoc/office-packages';
import { PICTURE, TextDocumentState } from '@livedoc/text-documents';
import { ImageUploadError } from '@/lib/upload-image';
import { textDocumentSchema as schema } from './text-document-schema';
import {
  PICTURE_UNREADABLE,
  placePictureFile,
  placeStoredPicture,
  storeOrKeep,
  type PicturePlacing,
} from './text-document-picture-place';

const PNG = pngMeasuring(160, 80);

function setup() {
  const doc = schema.node('doc', null, [schema.nodes.paragraph!.create(null, [schema.text('ab')])]);
  const view = new EditorView(document.createElement('div'), {
    state: EditorState.create({ doc, selection: TextSelection.create(doc, 2) }),
  });
  const live = TextDocumentState.load();
  const onRefused = vi.fn();
  const placing: PicturePlacing = {
    view: () => view,
    doc: () => live,
    room: () => ({ width: 468, height: 648 }),
    onRefused,
  };
  const picture = () => {
    let found: { attrs: Record<string, unknown> } | undefined;
    view.state.doc.descendants((n) => {
      if (n.type.name === PICTURE) found = n;
    });
    return found;
  };
  return { view, live, placing, onRefused, picture };
}

const file = (bytes: Uint8Array) => new File([bytes.slice()], 'p.png', { type: 'image/png' });
const photo = (orientation: number | null = null) =>
  new File([phonePhoto(orientation)], 'beach.jpg', { type: 'image/jpeg' });

/** A browser that draws every photo as this picture. */
const drawsAs = (picture: Uint8Array<ArrayBuffer>) => {
  vi.stubGlobal('createImageBitmap', async () => ({ width: 1, height: 1, close: () => {} }));
  vi.stubGlobal(
    'OffscreenCanvas',
    class {
      getContext = () => ({ drawImage: () => {} });
      convertToBlob = async () => new Blob([picture]);
    },
  );
};

afterEach(() => vi.unstubAllGlobals());

describe('placePictureFile', () => {
  it('stores the file in the gallery and places it at the caret, at its size', async () => {
    const { live, placing, picture } = setup();
    const placed = await placePictureFile(placing, file(PNG), async () => 'img-1');
    expect(placed).toBe(true);
    const key = await mediaKeyOf(PNG);
    expect(picture()?.attrs).toMatchObject({ media: key, width: 120, height: 60 });
    expect(TextDocumentState.media(live, key)).toEqual({ mediaType: 'image/png', image: 'img-1' });
  });

  it('writes the media in the change that puts the picture in, one update the room judges whole', async () => {
    const { view, live, placing } = setup();
    const inside: boolean[] = [];
    view.setProps({
      dispatchTransaction(tr) {
        // y-prosemirror writes the view's change here, inside whatever transaction is open on the state.
        inside.push((live as unknown as { _transaction: unknown })._transaction !== null);
        view.updateState(view.state.apply(tr));
      },
    });
    const origins: unknown[] = [];
    live.on('update', (_update: Uint8Array, origin: unknown) => origins.push(origin));
    await placePictureFile(placing, file(PNG), async () => 'img-1');
    expect(inside).toEqual([true]);
    expect(origins).toEqual([ySyncPluginKey]);
  });

  it('keeps the bytes where the gallery cannot hold it', async () => {
    const { live, placing } = setup();
    await placePictureFile(placing, file(PNG), async () => null);
    expect(TextDocumentState.media(live, await mediaKeyOf(PNG))).toEqual({
      mediaType: 'image/png',
      bytes: PNG,
    });
  });

  it('places a photo that lies turned as it is seen, and stores that', async () => {
    const { live, placing, picture } = setup();
    const upright = pngMeasuring(80, 160);
    drawsAs(upright);
    const stored: Uint8Array[] = [];
    await placePictureFile(placing, photo(6), async (own) => {
      stored.push(new Uint8Array(await own.arrayBuffer()));
      return 'img-1';
    });
    expect(stored).toEqual([upright]);
    expect(picture()?.attrs).toMatchObject({ width: 60, height: 120 });
    const key = await mediaKeyOf(upright);
    expect(TextDocumentState.media(live, key)).toEqual({ mediaType: 'image/png', image: 'img-1' });
  });

  it.each([
    ['no gallery', null],
    ['This Browser', 'data:image/jpeg;base64,AA=='],
  ])('keeps nothing of a photo but its picture in the document itself (%s)', async (_, stored) => {
    const { live, placing, picture } = setup();
    await placePictureFile(placing, photo(), async () => stored);
    const media = TextDocumentState.media(live, picture()!.attrs.media as string)!;
    expect(media).toMatchObject({ mediaType: 'image/jpeg', bytes: expect.any(Uint8Array) });
    expect(toldBy((media as { bytes: Uint8Array }).bytes)).toEqual([]);
  });

  it('places nothing, and says why, where the file holds no picture', async () => {
    const { placing, onRefused, picture } = setup();
    const none = file(new TextEncoder().encode('no picture'));
    expect(await placePictureFile(placing, none, async () => null)).toBe(false);
    expect(onRefused).toHaveBeenCalledWith(PICTURE_UNREADABLE);
    expect(picture()).toBeUndefined();
  });

  it('places nothing, and says why, when the store refuses it', async () => {
    const { placing, onRefused, picture } = setup();
    const refusal = new ImageUploadError('Your image gallery is full.', 'gallery_full');
    const placed = await placePictureFile(placing, file(PNG), () => Promise.reject(refusal));
    expect(placed).toBe(false);
    expect(onRefused).toHaveBeenCalledWith('Your image gallery is full.');
    expect(picture()).toBeUndefined();
  });

  it('says a picture it cannot read could not be read', async () => {
    const { placing, onRefused } = setup();
    expect(await placeStoredPicture(placing, new TextEncoder().encode('no'), 'img-1')).toBe(false);
    expect(onRefused).toHaveBeenCalledWith(PICTURE_UNREADABLE);
  });
});

describe('storeOrKeep', () => {
  it('answers the gallery id, none on images_unavailable, and passes any other refusal on', async () => {
    expect(await storeOrKeep(async () => ({ image: { id: 'img' } }))(file(PNG))).toBe('img');
    const unavailable = new ImageUploadError('Not here.', 'images_unavailable');
    expect(await storeOrKeep(() => Promise.reject(unavailable))(file(PNG))).toBeNull();
    const full = new ImageUploadError('Full.', 'gallery_full');
    await expect(storeOrKeep(() => Promise.reject(full))(file(PNG))).rejects.toBe(full);
  });
});
