// Pictures as phones and programs make them, each with a made-up place and phone, for the tests of what a stored
// picture holds (docs/specs/009-elements/images.md "What a stored picture holds"). Not a `.test.ts` file, so vitest
// doesn't collect it as a suite.
import { crc32 } from '@livedoc/office-packages';
import { base64ToBytes } from '../bytes';
import { asciiBytes, joined, u16beBytes, u32beBytes, u32leBytes } from '../image-bytes';

export const PLACE = '+52.3702+004.8952/';
export const PHONE = 'Made-up Phone 9 Pro';
export const SOUND = 'FRAMES AND SOUND';

/** What of the made-up person is still in the bytes: the place, the phone, the film. */
export const toldBy = (bytes: Uint8Array): string[] => {
  const text = new TextDecoder('latin1').decode(bytes);
  return [PLACE, PHONE, SOUND].filter((words) => text.includes(words));
};

const real = (base64: string) => (): Uint8Array<ArrayBuffer> => base64ToBytes(base64)!;

/** Real JPEGs, 24 pixels wide: drawn in one scan, in several with tables between them, and in parts that restart. */
export const REAL_JPEGS = {
  baseline: real(
    '/9j/4AAQSkZJRgABAQAAAAAAAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAQABgDAREAAhEBAxEB/8QAFgABAQEAAAAAAAAAAAAAAAAABAMG/8QAJxAAAgEDAgMJAAAAAAAAAAAAAQIDABEhBBIxQfAFEyJRYXGRweH/xAAaAQACAgMAAAAAAAAAAAAAAAAABAIHAwUG/8QAIBEAAgICAgIDAAAAAAAAAAAAAQIAAwQRBRIhMiIxof/aAAwDAQACEQMRAD8Ax660LAqKwYAnlw6zUTwrF+7DYliZOQjL2UyAk0ro4G3d6Xx1907VxYB+X1EEzLCDs/sJIVJFmGM+EHPv8VmfifB8HUK8w9vaGOogXO9mG4G3C9qsHHwClYVgNzkrM4sOyk6hY5kE5kZiq+S5xQeLG/AmvuybH3pog9oLBKO7iQi/MnP7TS4asNGLi+4j3M//2Q==',
  ),
  progressive: real(
    '/9j/4AAQSkZJRgABAQAAAAAAAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wgARCAAQABgDASIAAhEBAxEB/8QAFwAAAwEAAAAAAAAAAAAAAAAAAAMEBf/EABYBAQEBAAAAAAAAAAAAAAAAAAMEBf/aAAwDAQACEAMQAAABx1yq1b6hIpf/xAAaEAACAwEBAAAAAAAAAAAAAAAAARESIQIT/9oACAEBAAEFAr5PIyyE99If/8QAGhEAAgIDAAAAAAAAAAAAAAAAAAEDBREhQf/aAAgBAwEBPwGSw3lCsmuH/8QAGBEBAAMBAAAAAAAAAAAAAAAAAQACBSH/2gAIAQIBAT8BrlB0jkjP/8QAGBAAAgMAAAAAAAAAAAAAAAAAAAERICH/2gAIAQEABj8CpJiP/8QAHBAAAwABBQAAAAAAAAAAAAAAAAERITFBUWGR/9oACAEBAAE/IVCpOlU9KRz4R3byJzOLojEH/9oADAMBAAIAAwAAABB4z//EABgRAQADAQAAAAAAAAAAAAAAAAEAIZEx/9oACAEDAQE/EAoY9glLZ//EABcRAQEBAQAAAAAAAAAAAAAAAAEAMSH/2gAIAQIBAT8QEA3bpBf/xAAgEAEAAgEDBQEAAAAAAAAAAAABESEAMUHwUXGBkcHh/9oACAEBAAE/EBFALtpy8A54Jrn3EkgVdG+/rG1EgxpMYFo6FqxDlk7rf7n/2Q==',
  ),
  restarts: real(
    '/9j/2wBDAAgQEBMQExYWFhYWFhoYGhsbGxoaGhobGxsdHR0iIiIdHR0bGx0dICAiIiUmJSMjIiMmJigoKDAwLi44ODpFRVP/3QAEAAP/xAGiAAABBQEBAQEBAQAAAAAAAAAAAQIDBAUGBwgJCgsBAAMBAQEBAQEBAQEAAAAAAAABAgMEBQYHCAkKCxAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6EQACAQIEBAMEBwUEBAABAncAAQIDEQQFITEGEkFRB2FxEyIygQgUQpGhscEJIzNS8BVictEKFiQ04SXxFxgZGiYnKCkqNTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqCg4SFhoeIiYqSk5SVlpeYmZqio6Slpqeoqaqys7S1tre4ubrCw8TFxsfIycrS09TV1tfY2dri4+Tl5ufo6ery8/T19vf4+fr/wAARCAAgABgDARIAAhIAAxIA/9oADAMBAAIRAxEAPwDiic4IPvVJWx198V48aXc9ipSad1ofqv1jlm0eBKV9H3NiHL47YzWZvwcqWB7Vxexs/wBD3Y0m97f8MfSxrXVnZniKVvXt3NGdtp6ccis+WTzQM9QK+XlQte3X+v8Ahj650bdPM9WU+Tr5nmSlzo//0PPHxtyOtZm/3r6+VHmnp9x9f9We68z1J125NPS3U8GVTZ2v3NKFg5GevpVeFgDmvnJYeUI7fefTzpOSsfQQrOXXVHiwl/JdMuTkIw/Gobkj69fpXh08O5x030PeoQaue3LEONup4Ep3Tvb/ACP/2Q==',
  ),
} as const;

export const segment = (marker: number, data: readonly number[]): number[] => [
  0xff,
  marker,
  ...u16beBytes(data.length + 2),
  ...data,
];

const u16leBytes = (n: number): number[] => u16beBytes(n).reverse();

/** Exif's block: the way up, where one is given, then the phone and the place as a camera writes them beside it. */
export const tiff = (orientation: number | null = null, big = true): number[] => {
  const [u16, u32] = big ? [u16beBytes, u32beBytes] : [u16leBytes, u32leBytes];
  const entry = [...u16(0x0112), ...u16(3), ...u32(1), ...u16(orientation ?? 0), 0, 0];
  return [
    ...asciiBytes(big ? 'MM' : 'II'),
    ...[...u16(0x2a), ...u32(8), ...u16(orientation === null ? 0 : 1)],
    ...(orientation === null ? [] : entry),
    ...[...u32(0), ...asciiBytes(`${PHONE}\0GPS ${PLACE}`)],
  ];
};

export const exifSegment = (orientation: number | null = null, big = true): number[] =>
  segment(0xe1, [...asciiBytes('Exif\0\0'), ...tiff(orientation, big)]);

/** What a motion photo carries behind the picture: a film whose own header names the place and the phone. */
export const film: readonly number[] = asciiBytes(
  `\0\0\0\x18ftypmp42\0\0\0\0isommp42 moov udta ${PLACE} ${PHONE} mdat ${SOUND}`,
);

/** The JPEG with the segments put right after its start. */
export const withSegments = (
  jpeg: Uint8Array,
  ...segments: readonly (readonly number[])[]
): Uint8Array<ArrayBuffer> => joined([jpeg.subarray(0, 2), ...segments, jpeg.subarray(2)]);

/** A photo as a phone takes it: the way it was held, the place, the phone, and three seconds of film behind it. */
export const phonePhoto = (orientation: number | null = null): Uint8Array<ArrayBuffer> =>
  joined([withSegments(REAL_JPEGS.baseline(), exifSegment(orientation)), film]);

/** The bytes the segments of that marker hold, in the order they stand before the first scan. */
export function segmentsOf(jpeg: Uint8Array, marker: number): Uint8Array[] {
  const found: Uint8Array[] = [];
  for (let at = 2; jpeg[at] === 0xff && jpeg[at + 1] !== 0xda && jpeg[at + 1] !== 0xd9;) {
    const length = (jpeg[at + 2]! << 8) | jpeg[at + 3]!;
    if (jpeg[at + 1] === marker) found.push(jpeg.slice(at + 4, at + 2 + length));
    at += 2 + length;
  }
  return found;
}

export const pngChunk = (name: string, data: readonly number[] = []): number[] => {
  const named = [...asciiBytes(name), ...data];
  return [...u32beBytes(data.length), ...named, ...u32beBytes(crc32(Uint8Array.from(named)))];
};

const pngFile = (
  [width, height]: readonly [number, number],
  before: readonly number[] = [],
  after: readonly number[] = [],
) =>
  joined([
    [0x89, ...asciiBytes('PNG'), 0x0d, 0x0a, 0x1a, 0x0a],
    pngChunk('IHDR', [...u32beBytes(width), ...u32beBytes(height), 8, 2, 0, 0, 0]),
    before,
    pngChunk('IDAT', [0x78, 0x9c, 0x63, 0xf8, 0xcf, 0xc0, 0, 0, 3, 1, 1, 0]),
    after,
    pngChunk('IEND'),
  ]);

/** A PNG of one red pixel, with the chunks before its pixels and behind them. */
export const png = (before?: readonly number[], after?: readonly number[]) =>
  pngFile([1, 1], before, after);

/** A PNG whose head says that it measures so much, with the pixels of one. */
export const pngMeasuring = (width: number, height: number) => pngFile([width, height]);

export const webpChunk = (name: string, data: readonly number[]): number[] => [
  ...asciiBytes(name),
  ...u32leBytes(data.length),
  ...data,
  ...(data.length % 2 ? [0] : []),
];

export const webp = (...chunks: readonly (readonly number[])[]) => {
  const body = [...asciiBytes('WEBP'), ...chunks.flat()];
  return joined([asciiBytes('RIFF'), u32leBytes(body.length), body]);
};

/** One frame of a GIF of one pixel, with no colour table of its own. */
export const gifFrame = [0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 0x44, 0x01, 0];

export const gif = (...blocks: readonly (readonly number[])[]) =>
  joined([
    [...asciiBytes('GIF89a'), 1, 0, 1, 0, 0x80, 0, 0, 0, 0, 0, 255, 255, 255],
    blocks.flat(),
    [0x3b],
  ]);

// Files of `size` bytes in all whose picture is zeros: too few a decoder would draw, all that what strips one reads.
export const pngOfSize = (size: number) => {
  const [head, end] = [png().subarray(0, 33), png().subarray(-12)];
  const pixels = size - head.length - end.length - 12;
  return joined([head, u32beBytes(pixels), asciiBytes('IDAT'), new Uint8Array(pixels + 4), end]);
};

export const jpegOfSize = (size: number) =>
  joined([[0xff, 0xd8, 0xff, 0xda, 0, 2], new Uint8Array(size - 8), [0xff, 0xd9]]);

export const webpOfSize = (size: number) =>
  joined([
    ...[asciiBytes('RIFF'), u32leBytes(size - 8), asciiBytes('WEBPVP8 '), u32leBytes(size - 20)],
    new Uint8Array(size - 20),
  ]);

/** A colour profile of version `version` with the tags, each its own data but for those that share the same array. */
export function colourProfile(
  tags: Readonly<Record<string, readonly number[]>>,
  version = 4,
): Uint8Array<ArrayBuffer> {
  const header = Array<number>(128).fill(0x4d);
  header.splice(8, 1, version);
  header.splice(36, 4, ...asciiBytes('acsp'));
  const names = Object.keys(tags);
  const start = 128 + 4 + names.length * 12;
  const data: number[] = [];
  const placed = new Map<readonly number[], number>();
  for (const bytes of Object.values(tags))
    if (!placed.has(bytes)) {
      placed.set(bytes, start + data.length);
      data.push(...bytes);
    }
  const table = names.flatMap((name) => [
    ...asciiBytes(name),
    ...u32beBytes(placed.get(tags[name]!)!),
    ...u32beBytes(tags[name]!.length),
  ]);
  return joined([header, u32beBytes(names.length), table, data]);
}
