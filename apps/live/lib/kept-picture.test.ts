// docs/specs/009-elements/images.md "What a stored picture holds": a photo that lies turned stands upright once it is in.
import { phonePhoto, png } from '@livedoc/api-schema/testing-photos';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeCodec } from './import-images/test-fakes';
import { uprightPhoto } from './upright-photo';

const SIXTEEN_MEGAPIXELS = 4096 * 4096;

const photo = (orientation: number | null) =>
  new File([phonePhoto(orientation)], 'beach.jpg', { type: 'image/jpeg' });

afterEach(() => vi.restoreAllMocks());

describe('a photo as it comes in', () => {
  it.each([
    ['says nothing of it', photo(null)],
    ['says that it stands upright', photo(1)],
    ['is no photo', new File([png()], 'shot.png', { type: 'image/png' })],
  ])('stays the file it is where it %s', async (_, file) => {
    const { codec, calls } = fakeCodec();
    expect(await uprightPhoto(file, codec)).toBe(file);
    expect(calls.decode).toBe(0);
  });

  it('is drawn upright where only its note turns it, under its own name', async () => {
    const { codec, calls } = fakeCodec({ size: { width: 3024, height: 4032 } });
    const upright = await uprightPhoto(photo(6), codec);
    expect(calls.encode).toEqual([{ type: 'image/jpeg', width: 3024, height: 4032 }]);
    expect(calls.closed).toBe(1);
    expect([upright.name, upright.type, upright.size]).toEqual(['beach.jpg', 'image/jpeg', 1000]);
  });

  it('is drawn no larger than a phone draws, in its own shape', async () => {
    const { codec, calls } = fakeCodec({ size: { width: 6000, height: 8000 } });
    await uprightPhoto(photo(8), codec);
    const { width, height } = calls.encode[0]!;
    expect(width * height).toBeLessThanOrEqual(SIXTEEN_MEGAPIXELS);
    expect(width * height).toBeGreaterThan(SIXTEEN_MEGAPIXELS * 0.99);
    expect(width / height).toBeCloseTo(0.75, 2);
  });

  it('stays the file it is where the browser cannot read it', async () => {
    const file = photo(6);
    expect(await uprightPhoto(file, fakeCodec({ size: null }).codec)).toBe(file);
  });

  it('stays the file it is where the browser cannot draw it, and says so', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const file = photo(6);
    const { codec, calls } = fakeCodec({ encodedSize: () => null });
    expect(await uprightPhoto(file, codec)).toBe(file);
    expect(calls.closed).toBe(1);
    expect(warn).toHaveBeenCalledWith('[images] upright.not-drawn', { width: 100, height: 100 });
  });
});
