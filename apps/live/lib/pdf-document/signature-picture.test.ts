import { describe, expect, it, vi } from 'vitest';
import { PDF_INITIALS_WIDTH_PT, PDF_SIGNATURE_WIDTH_PT } from '@livedoc/pdf-documents';
import type { PictureDrawing } from './custom-stamp-picture';
import {
  hasInk,
  inkBounds,
  paperCleared,
  penWidth,
  SIGNATURE_PEN_PX,
  signatureNatural,
  signaturePicture,
  type SignatureRendering,
} from './signature-picture';

/** A raster of `width` by `height`, clear but where `inked` says, there opaque black. */
function raster(width: number, height: number, inked: (x: number, y: number) => boolean) {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1)
    for (let x = 0; x < width; x += 1) if (inked(x, y)) rgba[(y * width + x) * 4 + 3] = 255;
  return { rgba, width, height };
}

// signing.md "Drawn signatures": drawn and typed ones are cropped to their ink (default).
describe('inkBounds', () => {
  it('is the box of every pixel with ink, padded and held to the raster', () => {
    const r = raster(20, 10, (x, y) => x >= 5 && x <= 8 && y >= 2 && y <= 3);
    expect(inkBounds(r, 1)).toEqual({ x: 4, y: 1, width: 6, height: 4 });
    expect(inkBounds(r, 9)).toEqual({ x: 0, y: 0, width: 18, height: 10 });
  });

  it('is null where nothing was drawn', () => {
    expect(
      inkBounds(
        raster(4, 4, () => false),
        2,
      ),
    ).toBeNull();
  });
});

// signing.md "Drawn signatures": Make the paper transparent turns near-white to clear.
describe('paperCleared', () => {
  it('clears near-white pixels and keeps the ink and its own colours', () => {
    const rgba = new Uint8ClampedArray([
      255, 255, 255, 255, 245, 250, 241, 255, 20, 30, 200, 255, 239, 255, 255, 255,
    ]);
    const cleared = paperCleared(rgba);
    expect([...cleared]).toEqual([
      255, 255, 255, 0, 245, 250, 241, 0, 20, 30, 200, 255, 239, 255, 255, 255,
    ]);
    expect(rgba[3]).toBe(255);
  });
});

describe('penWidth', () => {
  it('follows the pressure the device gives, half to one and a half of the pen', () => {
    expect(penWidth(0)).toBe(SIGNATURE_PEN_PX);
    expect(penWidth(0.5)).toBe(SIGNATURE_PEN_PX);
    expect(penWidth(1)).toBe(SIGNATURE_PEN_PX * 1.5);
    expect(penWidth(0.01)).toBeCloseTo(SIGNATURE_PEN_PX * 0.51);
  });
});

// signing.md "Drawn signatures": Its natural size (default).
describe('signatureNatural', () => {
  it('is a signature 180 pt wide, initials 72 pt, the shape kept', () => {
    expect(signatureNatural('signature', { width: 600, height: 200 })).toEqual({
      width: PDF_SIGNATURE_WIDTH_PT,
      height: 60,
    });
    expect(signatureNatural('initials', { width: 100, height: 100 })).toEqual({
      width: PDF_INITIALS_WIDTH_PT,
      height: 72,
    });
  });
});

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const PDF = new TextEncoder().encode('%PDF-1.7\n');

/** The browser, faked: every picture read 600 by 200, encoded as a PNG of 100 bytes. */
const drawing: PictureDrawing<string> = {
  read: vi.fn(async () => ({ width: 600, height: 200, held: 'picture' })),
  encode: vi.fn(async () => PNG.slice()),
  page: vi.fn(async () => null),
};
const rendering = (over: Partial<SignatureRendering> = {}): SignatureRendering => ({
  strokes: vi.fn(async () => PNG.slice()),
  typed: vi.fn(async () => PNG.slice()),
  cleared: vi.fn(async () => PNG.slice()),
  ...over,
});

// signing.md "Drawn signatures": three ways, Draw, Type and Upload.
describe('signaturePicture', () => {
  const stroke = [{ x: 1, y: 1, pressure: 0 }];

  it('draws strokes and a name, the name trimmed, in the colour chosen', async () => {
    const browser = rendering();
    const drawn = await signaturePicture(
      { way: 'drawn', strokes: [stroke], colour: '#000000' },
      browser,
      drawing,
    );
    expect(drawn).toMatchObject({ ok: true, picture: { type: 'png', width: 600 } });
    await signaturePicture(
      { way: 'typed', name: '  Ada  ', face: 'Caveat', colour: '#1d4ed8' },
      browser,
      drawing,
    );
    expect(browser.typed).toHaveBeenCalledWith('Ada', 'Caveat', '#1d4ed8');
  });

  it('clears an upload’s paper only where asked', async () => {
    const browser = rendering();
    await signaturePicture(
      { way: 'uploaded', bytes: PNG.slice(), transparent: false },
      browser,
      drawing,
    );
    expect(browser.cleared).not.toHaveBeenCalled();
    const cleared = await signaturePicture(
      { way: 'uploaded', bytes: PNG.slice(), transparent: true },
      browser,
      drawing,
    );
    expect(browser.cleared).toHaveBeenCalledOnce();
    expect(cleared).toMatchObject({ ok: true, picture: { type: 'png' } });
  });

  it('refuses a PDF, or nothing drawn, as unreadable', async () => {
    const refused = { ok: false, refusal: 'unreadable' };
    expect(
      await signaturePicture(
        { way: 'uploaded', bytes: PDF, transparent: true },
        rendering(),
        drawing,
      ),
    ).toEqual(refused);
    const blank = rendering({ strokes: vi.fn(async () => null) });
    expect(
      await signaturePicture({ way: 'drawn', strokes: [], colour: '#000000' }, blank, drawing),
    ).toEqual(refused);
  });
});

describe('hasInk', () => {
  it('is a stroke drawn, a name typed, a file chosen', () => {
    expect(hasInk({ way: 'drawn', strokes: [[]], colour: '#000000' })).toBe(false);
    expect(hasInk({ way: 'typed', name: ' ', face: 'Caveat', colour: '#000000' })).toBe(false);
    expect(hasInk({ way: 'typed', name: 'Ada', face: 'Caveat', colour: '#000000' })).toBe(true);
  });
});
