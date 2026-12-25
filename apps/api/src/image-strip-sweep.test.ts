// docs/specs/009-elements/images.md "What a stored picture holds": what is stored already passes today's rule too.
import { IMAGE_STRIP_RULE } from '@livedoc/api-schema';
import { phonePhoto, PLACE, png, pngChunk, toldBy } from '@livedoc/api-schema/testing-photos';
import { asciiBytes } from '@livedoc/api-schema/image-bytes';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { imageTotalsByOwner, insertImage } from './db';
import { IMAGE_STRIP_BATCH, sweepImageStrip } from './image-strip-sweep';
import { sqliteD1 } from './test-sqlite-d1';
import type { Env } from './types';

type Kept = { bytes: Uint8Array; etag: string; meta: R2PutOptions };

/** Object storage as the sweep uses it: a put that names the bytes it means only lands over those. */
function storage() {
  const objects = new Map<string, Kept>();
  let written = 0;
  const put = vi.fn(async (id: string, bytes: Uint8Array, options: R2PutOptions = {}) => {
    const wanted = (options.onlyIf as R2Conditional | undefined)?.etagMatches;
    if (wanted !== undefined && objects.get(id)?.etag !== wanted) return null;
    objects.set(id, { bytes, etag: `etag-${(written += 1)}`, meta: options });
    return {};
  });
  const get = vi.fn(async (id: string) => {
    const kept = objects.get(id);
    if (!kept) return null;
    const { httpMetadata, customMetadata } = kept.meta;
    return {
      etag: kept.etag,
      httpMetadata,
      customMetadata,
      arrayBuffer: async () => kept.bytes.slice().buffer,
    };
  });
  return { objects, put, get };
}

let db: ReturnType<typeof sqliteD1>;
let images: ReturnType<typeof storage>;
let env: Env;
const META = {
  httpMetadata: { contentType: 'image/jpeg' },
  customMetadata: { ownerId: 'owner', originalName: 'holiday.jpg' },
};

/** A picture stored before the rule had a number. */
async function stored(id: string, bytes: Uint8Array | null): Promise<void> {
  await insertImage(env, {
    id,
    ownerId: 'owner',
    contentType: 'image/jpeg',
    byteSize: bytes?.length ?? 1,
    width: 1,
    height: 1,
    sha256: id,
    originalName: null,
  });
  await env.DB.prepare('UPDATE images SET strip_rule = 0 WHERE id = ?').bind(id).run();
  if (bytes) await images.put(id, bytes, META);
}
const ruleOf = async (id: string) =>
  (
    await env.DB.prepare('SELECT strip_rule FROM images WHERE id = ?')
      .bind(id)
      .first<{ strip_rule: number }>()
  )?.strip_rule;

beforeEach(() => {
  db = sqliteD1();
  images = storage();
  env = { ...db.env, IMAGES: images } as unknown as Env;
  vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('the sweep of stored pictures', () => {
  it('takes the place and the film out of a photo, under the same id, and corrects its size', async () => {
    await stored('photo', phonePhoto());
    await stored('drawing', png(pngChunk('tEXt', asciiBytes(PLACE))));
    expect(toldBy(images.objects.get('photo')!.bytes)).toHaveLength(3);

    expect(await sweepImageStrip(env)).toEqual({
      checked: 2,
      rewritten: { 'image/jpeg': 1, 'image/png': 1 },
      unreadable: 0,
      gone: 0,
      failed: 0,
    });
    const [photo, drawing] = ['photo', 'drawing'].map((id) => images.objects.get(id)!);
    expect([...toldBy(photo!.bytes), ...toldBy(drawing!.bytes)]).toEqual([]);
    expect(photo!.meta).toMatchObject(META);
    expect((await imageTotalsByOwner(env, 'owner')).bytes).toBe(
      photo!.bytes.length + drawing!.bytes.length,
    );
  });

  it('looks at each picture once, and writes nothing over one that holds its picture alone', async () => {
    await stored('plain', png());
    const before = images.put.mock.calls.length;
    expect(await sweepImageStrip(env)).toMatchObject({ checked: 1, rewritten: {} });
    expect(images.put.mock.calls).toHaveLength(before);
    expect(await ruleOf('plain')).toBe(IMAGE_STRIP_RULE);
    expect(await sweepImageStrip(env)).toMatchObject({ checked: 0 });
  });

  it('leaves what it cannot read as it is, and passes a row whose bytes are gone', async () => {
    const odd = Uint8Array.from(asciiBytes('no picture anybody could draw'));
    await stored('odd', odd);
    await stored('gone', null);
    expect(await sweepImageStrip(env)).toMatchObject({ checked: 2, unreadable: 1, gone: 1 });
    expect(images.objects.get('odd')!.bytes).toEqual(odd);
    expect([await ruleOf('odd'), await ruleOf('gone')]).toEqual([
      IMAGE_STRIP_RULE,
      IMAGE_STRIP_RULE,
    ]);
  });

  it('never brings back a picture deleted meanwhile, and says only numbers', async () => {
    await stored('photo', phonePhoto());
    const read = images.get.getMockImplementation()!;
    images.get.mockImplementationOnce(async (id) => {
      const object = await read(id);
      images.objects.delete(id);
      return object;
    });
    expect(await sweepImageStrip(env)).toMatchObject({ checked: 1, rewritten: {}, failed: 1 });
    expect(images.objects.size).toBe(0);
    expect(await ruleOf('photo')).toBe(0);
    const said = JSON.stringify([
      ...vi.mocked(console.info).mock.calls,
      ...vi.mocked(console.error).mock.calls,
    ]);
    expect(said).not.toMatch(/photo"|holiday|owner/);
  });

  it('takes a few at a time', async () => {
    for (let n = 0; n <= IMAGE_STRIP_BATCH; n += 1) await stored(`p${n}`, png());
    expect(await sweepImageStrip(env)).toMatchObject({ checked: IMAGE_STRIP_BATCH });
    expect(await sweepImageStrip(env)).toMatchObject({ checked: 1 });
  });

  it('does nothing where the deployment keeps no images', async () => {
    expect(await sweepImageStrip({ ...db.env })).toMatchObject({ checked: 0 });
  });
});
