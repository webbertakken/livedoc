// docs/specs/029-sheets/files-and-print.md "Print", D701: a printed page's charts and images as the PDF's pictures, a
// whole PNG or JPEG as it came, the rest drawn and cut, a picture that cannot be read left out.
import { describe, expect, it, vi } from 'vitest';
import {
  containedBox,
  objectPictures,
  PRINT_PICTURES_AT_ONCE,
  type ObjectDrawing,
} from './print-object-pictures';
import type { PrintObject } from './print-objects';

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);
const GIF = new Uint8Array([0x47, 0x49, 0x46, 0x38]);
const DRAWN = new Uint8Array([9, 9, 9]);
const box = { x: 10, y: 20, width: 60, height: 30 };

type Drawn = { args: number[] };

function drawingOf(images: Record<string, Uint8Array>, size = { width: 200, height: 100 }) {
  const drawn: Drawn[] = [];
  const canvases: [number, number][] = [];
  const decoded: string[] = [];
  const drawing: ObjectDrawing = {
    image: async (id) => images[id],
    decode: async (_bytes, type) => {
      decoded.push(type);
      return { source: {} as CanvasImageSource, ...size };
    },
    canvas: (width, height) => {
      canvases.push([width, height]);
      return {
        getContext: () => ({
          drawImage: (...args: unknown[]) => drawn.push({ args: args.slice(1) as number[] }),
        }),
        convertToBlob: async () => new Blob([DRAWN]),
      } as unknown as OffscreenCanvas;
    },
  };
  return { drawing, drawn, canvases, decoded };
}

const image = (more: Partial<PrintObject> = {}, fit: 'fill' | 'contain' = 'fill'): PrintObject => ({
  id: 'one',
  draw: { kind: 'image', imageId: 'a', fit },
  box,
  clip: box,
  ...more,
});

describe('objectPictures', () => {
  it('takes a whole PNG filling its box as it came, read but never drawn', async () => {
    const { drawing, canvases } = drawingOf({ a: PNG });
    const { pictures, leftOut } = await objectPictures([image()], drawing);
    expect(pictures).toEqual([{ kind: 'picture', ...box, bytes: PNG, format: 'png' }]);
    expect(leftOut).toBe(0);
    expect(canvases).toEqual([]);
  });

  it('keeps a picture in a cell in proportion, centred in its box', async () => {
    const { drawing } = drawingOf({ a: PNG }, { width: 200, height: 200 });
    const { pictures } = await objectPictures([image({}, 'contain')], drawing);
    expect(pictures[0]).toMatchObject({ x: 25, y: 20, width: 30, height: 30, format: 'png' });
  });

  it('draws a cut image, only the part that prints, at twice its printed size', async () => {
    const { drawing, drawn, canvases } = drawingOf({ a: PNG });
    const clip = { x: 40, y: 20, width: 30, height: 30 };
    const { pictures } = await objectPictures([image({ clip })], drawing);
    expect(pictures[0]).toEqual({ kind: 'picture', ...clip, bytes: DRAWN, format: 'png' });
    // 30 pt is 40 px, drawn at 2 per px; the whole picture drawn 30 pt to the left.
    expect(canvases).toEqual([[80, 80]]);
    expect(drawn[0]!.args).toEqual([-80, 0, 160, 80]);
  });

  it('draws a chart from its SVG, and an image in another format', async () => {
    const { drawing, decoded } = drawingOf({ a: GIF });
    const chart: PrintObject = { ...image(), draw: { kind: 'chart', svg: '<svg/>' } };
    const { pictures } = await objectPictures([chart, image()], drawing);
    expect(pictures.map((p) => p?.bytes)).toEqual([DRAWN, DRAWN]);
    expect(decoded).toEqual(['image/svg+xml', '']);
  });

  it('leaves out a picture that cannot be read or decoded, and counts it', async () => {
    const { drawing } = drawingOf({ a: PNG });
    const broken: ObjectDrawing = {
      ...drawing,
      decode: () => Promise.reject(new Error('no')),
    };
    const gone = image({ draw: { kind: 'image', imageId: 'gone', fit: 'fill' } });
    const chart: PrintObject = { ...image(), draw: { kind: 'chart', svg: '<svg/>' } };
    const { pictures, leftOut } = await objectPictures([gone, chart, image()], broken);
    expect(pictures.map((p) => p?.format ?? null)).toEqual([null, null, 'png']);
    expect(leftOut).toBe(2);
  });

  it(`reads at most ${PRINT_PICTURES_AT_ONCE} at once`, async () => {
    let now = 0;
    let most = 0;
    const { drawing } = drawingOf({ a: PNG });
    const image$ = vi.fn(async () => {
      now++;
      most = Math.max(most, now);
      await new Promise((done) => setTimeout(done, 1));
      now--;
      return PNG;
    });
    await objectPictures(
      Array.from({ length: 10 }, () => image()),
      { ...drawing, image: image$ },
    );
    expect(image$).toHaveBeenCalledTimes(10);
    expect(most).toBe(PRINT_PICTURES_AT_ONCE);
  });
});

describe('containedBox', () => {
  it('fits a tall picture to the height and a picture of no size to the box', () => {
    expect(containedBox(box, 10, 30)).toEqual({ x: 35, y: 20, width: 10, height: 30 });
    expect(containedBox(box, 0, 0)).toEqual(box);
  });
});
