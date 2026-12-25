// Test doubles for the pipeline's DOM seam (not shipped: imported by tests only).

import {
  gif,
  gifFrame,
  jpegOfSize,
  pngOfSize,
  webpOfSize,
} from '@livedoc/api-schema/testing-photos';
import type { DecodedImage, ImageCodec } from './types';

const OF_SIZE: Record<string, (size: number) => Uint8Array<ArrayBuffer>> = {
  'image/png': pngOfSize,
  'image/jpeg': jpegOfSize,
  'image/webp': webpOfSize,
  'image/gif': () => gif(gifFrame),
};

// A blob of `size` bytes that holds a picture of that type (a GIF, its own few); of any other type, zeros.
export function fakeImageBlob(type: string, size: number): Blob {
  return new Blob([OF_SIZE[type]?.(size) ?? new Uint8Array(size)], { type });
}

type FakeCodecOptions = {
  // Natural size decode reports; null = the browser can't decode it.
  size?: { width: number; height: number } | null;
  // Bytes an encode returns per output type; null = encode fails.
  encodedSize?: (type: string, width: number, height: number) => number | null;
  // Types the fake browser can encode; others come back as PNG, like a real canvas.
  encodable?: string[];
};

export function fakeCodec(opts: FakeCodecOptions = {}) {
  const calls = {
    decode: 0,
    encode: [] as { type: string; width: number; height: number }[],
    closed: 0,
  };
  const codec: ImageCodec = {
    async decode() {
      calls.decode += 1;
      const size = opts.size === undefined ? { width: 100, height: 100 } : opts.size;
      if (!size) return null;
      const decoded: DecodedImage = { ...size, close: () => void (calls.closed += 1) };
      return decoded;
    },
    async encode(_image, width, height, type) {
      calls.encode.push({ type, width, height });
      const encodable = opts.encodable ?? ['image/webp', 'image/png', 'image/jpeg'];
      const outType = encodable.includes(type) ? type : 'image/png';
      const size = opts.encodedSize ? opts.encodedSize(outType, width, height) : 1000;
      if (size === null) return null;
      return fakeImageBlob(outType, size);
    },
  };
  return { codec, calls };
}
