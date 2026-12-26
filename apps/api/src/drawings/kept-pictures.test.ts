// What was made for one reader is kept for the next, exactly as it was (docs/specs/006-document/document-snapshots.md
// "Drawn once").
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeCaches } from '../test-fake-caches';
import type { Picture } from './draw-on-server';
import { keptPicture, type PictureKey } from './kept-pictures';

const key = (over: Partial<PictureKey> = {}): PictureKey => ({
  documentId: 'd1',
  tabId: 't1',
  of: 'file/xlsx',
  version: '1',
  ...over,
});
const file: Picture = {
  type: 'file',
  body: new Uint8Array([0, 200, 255]),
  headers: { 'Content-Disposition': 'attachment; filename="Begroting – één.xlsx"' },
};

describe('keptPicture', () => {
  beforeEach(() => {
    vi.spyOn(console, 'info').mockImplementation(() => undefined);
    vi.stubGlobal('caches', fakeCaches());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each<[string, Picture]>([
    ['a file, and what its answer says', file],
    ['a PNG', { type: 'png', body: new Uint8Array([1, 2]) }],
    ['a drawing', { type: 'svg', body: '<svg>é</svg>' }],
    ['that it was too large', { type: 'too-large' }],
  ])('gives the next reader %s', async (_, picture) => {
    const make = vi.fn(async () => ({ picture, keep: true }));
    expect(await keptPicture(key(), make)).toEqual(picture);
    expect(await keptPicture(key(), make)).toEqual(picture);
    expect(make).toHaveBeenCalledTimes(1);
  });

  it('makes one of its own for another document, tab, reader or state', async () => {
    const make = vi.fn(async () => ({ picture: file, keep: true }));
    await keptPicture(key(), make);
    for (const over of [
      { documentId: 'd2' },
      { tabId: 't2' },
      { of: 'file/ods' },
      { version: '2' },
    ])
      await keptPicture(key(over), make);
    expect(make).toHaveBeenCalledTimes(5);
  });

  it('gives what was made for one reader alone to nobody else, not even to one who waits', async () => {
    const make = vi.fn(async () => ({ picture: file, keep: false }));
    await Promise.all([keptPicture(key(), make), keptPicture(key(), make)]);
    await keptPicture(key(), make);
    expect(make).toHaveBeenCalledTimes(3);
  });

  it('is not left waiting by a reader whose making failed', async () => {
    const failed = vi.fn(async () => Promise.reject(new Error('broken')));
    await expect(keptPicture(key(), failed)).rejects.toThrow('broken');
    expect(await keptPicture(key(), async () => ({ picture: file, keep: true }))).toEqual(file);
  });
});
