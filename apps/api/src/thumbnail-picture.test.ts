import { beforeEach, describe, expect, it, vi } from 'vitest';
import { THUMBNAIL_BACKGROUND_HEADER } from '@livedoc/api-schema';
import type { DocumentEnv } from './types';

// docs/specs/006-document/document-snapshots.md "Pictures": what is kept, when it is drawn again, and what is left to the
// browser. The drawing and the rasteriser have their own tests (thumbnail.test.ts, thumbnail-png.test.ts).
const { getDocumentThumbnailSvg, getDocumentTabImageSvg, thumbnailPng } = vi.hoisted(() => ({
  getDocumentThumbnailSvg: vi.fn(),
  getDocumentTabImageSvg: vi.fn(),
  thumbnailPng: vi.fn(),
}));
vi.mock('./thumbnail', () => ({ getDocumentThumbnailSvg, getDocumentTabImageSvg }));
vi.mock('./thumbnail-png', () => ({ thumbnailPng }));

import { documentThumbnail, RESTED_MS, thumbnailResponse } from './thumbnail-picture';

const SVG = '<svg width="9" height="9"><rect fill="#0f172a"/></svg>';
const PNG = new Uint8Array([1, 2, 3]);
const subject = { id: 'd1', name: 'Doc', savedAt: 1000 };
const images = { get: vi.fn(), put: vi.fn() };
const env = { IMAGES: images } as unknown as DocumentEnv;
const ask = (over: Partial<Parameters<typeof documentThumbnail>[2]> = {}) =>
  documentThumbnail(env, subject, { tabId: null, size: 'small', appearance: 'dark', ...over });
const kept = (savedAt: number, background = '#0f172a') => ({
  body: 'kept bytes',
  customMetadata: { savedAt: String(savedAt), background },
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  images.get.mockResolvedValue(null);
  images.put.mockResolvedValue(undefined);
  getDocumentThumbnailSvg.mockResolvedValue(SVG);
  thumbnailPng.mockResolvedValue(PNG);
});

describe('documentThumbnail', () => {
  it('answers the picture kept from the current save, drawing nothing', async () => {
    images.get.mockResolvedValue(kept(1000));
    expect(await ask()).toEqual({ png: 'kept bytes', background: '#0f172a' });
    expect(images.get).toHaveBeenCalledExactlyOnceWith('thumb/d1/dark/small');
    expect(getDocumentThumbnailSvg).not.toHaveBeenCalled();
  });

  it.each(['small', 'large'] as const)(
    'draws a %s one again once the document was saved, and keeps it',
    async (size) => {
      images.get.mockResolvedValue(kept(999));
      expect(await ask({ size })).toEqual({ png: PNG, background: '#0f172a' });
      expect(thumbnailPng).toHaveBeenCalledExactlyOnceWith(SVG, size);
      expect(images.put).toHaveBeenCalledExactlyOnceWith(`thumb/d1/dark/${size}`, PNG, {
        httpMetadata: { contentType: 'image/png' },
        customMetadata: { savedAt: '1000', background: '#0f172a' },
      });
    },
  );

  it('answers before the picture is kept when the request can wait for that', async () => {
    let written = () => {};
    images.put.mockReturnValue(new Promise<void>((done) => (written = done)));
    const defer = vi.fn();
    expect(await ask({ defer })).toEqual({ png: PNG, background: '#0f172a' });
    expect(defer).toHaveBeenCalledOnce();
    written();
  });

  it('answers the picture all the same when it cannot be kept', async () => {
    images.put.mockRejectedValue(new Error('R2'));
    expect(await ask()).toMatchObject({ png: PNG });
    expect(console.warn).toHaveBeenCalledWith(
      '[thumbnail] picture write failed',
      expect.objectContaining({ documentId: 'd1', size: 'small' }),
    );
  });

  it('answers the SVG where the renderer would draw it wrong, or fails', async () => {
    thumbnailPng.mockResolvedValueOnce(null);
    expect(await ask()).toEqual({ svg: SVG });
    thumbnailPng.mockRejectedValueOnce(new Error('wasm'));
    expect(await ask()).toEqual({ svg: SVG });
    expect(images.put).not.toHaveBeenCalled();
  });

  it('leaves a document just written to the browser, so its room is free for the people in it', async () => {
    vi.useFakeTimers({ now: subject.savedAt + RESTED_MS - 1 });
    try {
      expect(await ask()).toEqual({ svg: SVG });
      expect(thumbnailPng).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(await ask()).toMatchObject({ png: PNG });
    } finally {
      vi.useRealTimers();
    }
  });

  it('has nothing to show for an empty document, or without a store', async () => {
    getDocumentThumbnailSvg.mockResolvedValue(null);
    expect(await ask()).toBeNull();
    expect(
      await documentThumbnail({} as DocumentEnv, subject, {
        tabId: null,
        size: 'small',
        appearance: 'dark',
      }),
    ).toBeNull();
  });

  it('answers the SVG with no size asked for, and a tab-scoped visitor their tab’s', async () => {
    expect(await ask({ size: null })).toEqual({ svg: SVG });
    getDocumentTabImageSvg.mockResolvedValue('<svg>their tab</svg>');
    expect(await ask({ tabId: 't2' })).toEqual({ svg: '<svg>their tab</svg>' });
    expect(images.get).not.toHaveBeenCalled();
  });
});

describe('thumbnailResponse', () => {
  it('sends a picture with its background, and leaves out one no header may carry', () => {
    const png = thumbnailResponse({ png: PNG, background: '#0f172a' }, 'private');
    expect(png.headers.get('Content-Type')).toBe('image/png');
    expect(png.headers.get(THUMBNAIL_BACKGROUND_HEADER)).toBe('#0f172a');
    expect(png.headers.get('Access-Control-Expose-Headers')).toContain(THUMBNAIL_BACKGROUND_HEADER);
    for (const background of [null, 'url(#dots)', 'red\r\nX: y'])
      expect(
        thumbnailResponse({ png: PNG, background }, 'private').headers.has(
          THUMBNAIL_BACKGROUND_HEADER,
        ),
      ).toBe(false);
  });

  it('sends a drawing as the SVG it is', () => {
    const svg = thumbnailResponse({ svg: SVG }, 'private');
    expect(svg.headers.get('Content-Type')).toContain('image/svg+xml');
  });
});
