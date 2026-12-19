// live-editing-and-storage.md "The layout": A replaced page; organising-pages.md "Deleting, extracting and replacing".
import type { BlobKey } from '@livedoc/document';
import { describe, expect, it } from 'vitest';
import { PDF_MAX_PAGES, PDF_PICTURE_MAX_SIDE_PX } from './limits';
import { PageContent } from './page-content';

const KEY = 'a'.repeat(64) as BlobKey;
const PICTURE_KEY = 'b'.repeat(64) as BlobKey;
const BOX = [0, 0, 595, 842] as const;
const PICTURE = { key: PICTURE_KEY, type: 'png', width: 1200, height: 800 } as const;

describe('PageContent', () => {
  it('reads a page of another file, by its blob and place, fitted to a box at a turn', () => {
    expect(PageContent.parse({ file: KEY, index: 2, box: [...BOX], turn: 90 })).toEqual({
      file: KEY,
      index: 2,
      box: BOX,
      turn: 90,
    });
  });

  it('reads a picture, as an added picture names one', () => {
    expect(PageContent.parse({ picture: PICTURE, box: [...BOX], turn: 0 })).toEqual({
      picture: PICTURE,
      box: BOX,
      turn: 0,
    });
  });

  it('reads a content that is none as none', () => {
    for (const value of [
      null,
      'content',
      { file: KEY, index: 0, box: [...BOX] },
      { file: KEY, index: 0, box: [...BOX], turn: 45 },
      { file: 'not a key', index: 0, box: [...BOX], turn: 0 },
      { file: KEY, index: -1, box: [...BOX], turn: 0 },
      { file: KEY, index: 1.5, box: [...BOX], turn: 0 },
      { file: KEY, index: PDF_MAX_PAGES, box: [...BOX], turn: 0 },
      { file: KEY, index: 0, box: [0, 0, 1, 842], turn: 0 },
      { file: KEY, index: 0, box: [0, 0, 595], turn: 0 },
      { picture: { ...PICTURE, width: PDF_PICTURE_MAX_SIDE_PX + 1 }, box: [...BOX], turn: 0 },
      { picture: { ...PICTURE, type: 'gif' }, box: [...BOX], turn: 0 },
      { box: [...BOX], turn: 0 },
    ])
      expect(PageContent.parse(value)).toBeNull();
  });

  it('writes an entry that reads back the same, sharing no array', () => {
    const file = { file: KEY, index: 1, box: BOX, turn: 180 } as const;
    const entry = PageContent.entry(file);
    expect(PageContent.parse(entry)).toEqual(file);
    expect((entry as { box: unknown }).box).not.toBe(BOX);
    expect(PageContent.parse(PageContent.entry({ picture: PICTURE, box: BOX, turn: 270 }))).toEqual(
      { picture: PICTURE, box: BOX, turn: 270 },
    );
  });

  it('names the blob each content takes', () => {
    expect(PageContent.key({ file: KEY, index: 0, box: BOX, turn: 0 })).toBe(KEY);
    expect(PageContent.key({ picture: PICTURE, box: BOX, turn: 0 })).toBe(PICTURE_KEY);
  });

  it('keys the pages replaced alike in any order, leaving out those not to hand', () => {
    const file = { file: KEY, index: 0, box: BOX, turn: 0 } as const;
    const picture = { picture: PICTURE, box: BOX, turn: 0 } as const;
    const one = PageContent.keyOf(
      new Map<string, PageContent>([
        ['p:3', file],
        ['n:a', picture],
      ]),
    );
    const two = PageContent.keyOf(
      new Map<string, PageContent>([
        ['n:a', picture],
        ['p:3', file],
      ]),
    );
    expect(one).toBe(two);
    expect(PageContent.keyOf(new Map())).toBe('');
    expect(PageContent.keyOf(new Map([['p:3', file]]), (key) => key !== KEY)).toBe('');
  });
});
