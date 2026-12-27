import { describe, expect, it } from 'vitest';
import { isThumbnailSize, PICTURE_MAX_UPSCALE, pictureFit } from './thumbnail-picture';

// docs/specs/006-document/document-snapshots.md "Pictures".
const svg = (width: number, height: number) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1" width="${width}" height="${height}"></svg>`;

describe('isThumbnailSize', () => {
  it('knows the two sizes and nothing a request makes up', () => {
    expect(['small', 'large', 'huge', '', 'toString'].map(isThumbnailSize)).toEqual([
      true,
      true,
      false,
      false,
      false,
    ]);
  });
});

describe('pictureFit', () => {
  it('fits the longer side to the size, either way up', () => {
    expect(pictureFit(svg(960, 100), 'small')).toEqual({ scale: 0.5, width: 480, height: 50 });
    expect(pictureFit(svg(100, 3200), 'large')).toEqual({ scale: 0.5, width: 50, height: 1600 });
  });

  it('grows a small drawing twice at most, and never draws a side of nothing', () => {
    expect(pictureFit(svg(10, 10), 'small')).toMatchObject({
      scale: PICTURE_MAX_UPSCALE,
      width: 20,
    });
    expect(pictureFit(svg(96_000, 4), 'small')).toMatchObject({ width: 480, height: 1 });
  });

  it('answers nothing for a root that names no size', () => {
    expect(pictureFit('<svg viewBox="0 0 9 9"></svg>', 'small')).toBeNull();
    expect(pictureFit(svg(0, 5), 'small')).toBeNull();
    expect(pictureFit('<svg stroke-width="9" height="9"></svg>', 'small')).toBeNull();
    // An element's size inside is never the drawing's.
    expect(pictureFit('<svg><rect width="9" height="9"/></svg>', 'small')).toBeNull();
  });
});
