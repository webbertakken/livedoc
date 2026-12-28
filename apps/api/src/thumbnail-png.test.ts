import { beforeEach, describe, expect, it, vi } from 'vitest';

// The wasm a Worker imports cannot be loaded here: the renderer is stood in for, and draws nothing but its scale.
const renderPng = vi.hoisted(() => vi.fn(async () => ({ png: new Uint8Array([7]) })));
vi.mock('@livedoc/render-png/worker', () => ({
  workerPngRenderer: { renderPng },
  workerFaceCovers: (code: number) => code < 0x250,
}));

import { PNG_SOURCE_MAX, thumbnailPng } from './thumbnail-png';

const svg = (width: number, height: number, body = '') =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">${body}</svg>`;

beforeEach(() => renderPng.mockClear());

describe('thumbnailPng', () => {
  it('draws at the scale the size asks for', async () => {
    expect(await thumbnailPng(svg(960, 100), 'small')).toEqual(new Uint8Array([7]));
    expect(renderPng).toHaveBeenCalledExactlyOnceWith(svg(960, 100), 0.5);
  });

  it.each([
    ['a character the typeface lacks', svg(400, 300, '<text font-size="16">🚀</text>')],
    ['a photo it cannot read', svg(400, 300, '<image href="data:image/webp;base64,AA"/>')],
    ['a root without a size', '<svg></svg>'],
    ['more than a Worker holds', svg(400, 300, 'x'.repeat(PNG_SOURCE_MAX))],
  ])('leaves %s undrawn', async (_what, drawing) => {
    expect(await thumbnailPng(drawing, 'small')).toBeNull();
    expect(renderPng).not.toHaveBeenCalled();
  });
});
