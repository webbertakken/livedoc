import { describe, expect, it } from 'vitest';
import {
  boardKeyText,
  LIVEDOC_BOARD_KEY,
  readBoardKey,
  SENT_PAGE_PIXELS,
  SENT_PAGE_POINTS,
  sentBoardRect,
  type BoardKey,
} from './board-key';

// remarkable-import.md "Notes on a board", R9, R29, R30.
describe('the page a board is sent on', () => {
  it('is the reMarkable 2 screen at 226 dots an inch, drawn at 1800 by 2400 pixels, both 3:4', () => {
    expect(LIVEDOC_BOARD_KEY).toBe('LiveDocBoard');
    expect(SENT_PAGE_POINTS).toEqual({ width: 447.3, height: 596.4 });
    expect(SENT_PAGE_PIXELS).toEqual({ width: 1800, height: 2400 });
    expect(SENT_PAGE_POINTS.width / SENT_PAGE_POINTS.height).toBeCloseTo(0.75, 10);
  });
});

describe('the canvas rectangle a sent page shows', () => {
  it('grows a wide drawing taller about its centre, to 3:4', () => {
    expect(sentBoardRect({ x: -120, y: 500, width: 1600, height: 400 })).toEqual({
      x: -120,
      y: -366.67,
      width: 1600,
      height: 2133.33,
    });
  });

  it('grows a tall drawing wider about its centre, to 3:4', () => {
    expect(sentBoardRect({ x: 0, y: 0, width: 1000, height: 4000 })).toEqual({
      x: -1000,
      y: 0,
      width: 3000,
      height: 4000,
    });
  });

  it('never shows less than 1404 by 1872 canvas px, so a small board is not enlarged', () => {
    expect(sentBoardRect({ x: 100, y: 100, width: 200, height: 100 })).toEqual({
      x: -502,
      y: -786,
      width: 1404,
      height: 1872,
    });
  });
});

describe('the board key', () => {
  const key: BoardKey = {
    v: 1,
    documentId: '8f0c2d1e-aaaa-4bbb-8ccc-000000000001',
    tabId: 't-1',
    rect: { x: -120, y: -40, width: 1600, height: 2133.33 },
  };

  it('is JSON in a fixed order, which reads back as it was', () => {
    const text = boardKeyText(key);
    expect(text).toBe(
      '{"v":1,"documentId":"8f0c2d1e-aaaa-4bbb-8ccc-000000000001","tabId":"t-1","rect":{"x":-120,"y":-40,"width":1600,"height":2133.33}}',
    );
    expect(readBoardKey(text)).toEqual(key);
  });

  it('reads anything else as no key', () => {
    const bad = (change: Record<string, unknown>) => JSON.stringify({ ...key, ...change });
    for (const text of [
      'not json',
      'null',
      '[]',
      bad({ v: 2 }),
      bad({ documentId: '' }),
      bad({ documentId: 'has space' }),
      bad({ tabId: 'x'.repeat(129) }),
      bad({ tabId: 7 }),
      bad({ rect: null }),
      bad({ rect: { x: 0, y: 0, width: 0, height: 10 } }),
      bad({ rect: { x: 0, y: 0, width: 10, height: -1 } }),
      bad({ rect: { x: 'a', y: 0, width: 10, height: 10 } }),
      bad({ rect: { x: 0, y: 0, width: 10 } }),
    ])
      expect(readBoardKey(text)).toBeNull();
  });
});
