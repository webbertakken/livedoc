// Reading and writing the numbers and names in a picture's bytes, for what reads its size (./image-size.ts) and what
// strips it (./image-strip). Pure and worker-safe.

export const u16be = (b: Uint8Array, i: number): number => (b[i]! << 8) | b[i + 1]!;
export const u16le = (b: Uint8Array, i: number): number => b[i]! | (b[i + 1]! << 8);
export const u24le = (b: Uint8Array, i: number): number =>
  b[i]! | (b[i + 1]! << 8) | (b[i + 2]! << 16);
export const u32be = (b: Uint8Array, i: number): number =>
  ((b[i]! << 24) >>> 0) + (b[i + 1]! << 16) + u16be(b, i + 2);
export const u32le = (b: Uint8Array, i: number): number => u24le(b, i) + b[i + 3]! * 0x1000000;

/** Whether the bytes at `i` spell `text`. */
export const tag = (b: Uint8Array, i: number, text: string): boolean =>
  [...text].every((ch, k) => b[i + k] === ch.charCodeAt(0));

export const u16beBytes = (n: number): number[] => [(n >>> 8) & 0xff, n & 0xff];
export const u32beBytes = (n: number): number[] => [...u16beBytes(n >>> 16), ...u16beBytes(n)];
export const u32leBytes = (n: number): number[] => u32beBytes(n).reverse();

/** The bytes that spell `text`, one a character. */
export const asciiBytes = (text: string): number[] => [...text].map((ch) => ch.charCodeAt(0));

/** The name of four letters at `i`. */
export const nameAt = (b: Uint8Array, i: number): string =>
  String.fromCharCode(...b.subarray(i, i + 4));

type Bytes = Uint8Array | readonly number[];

/** The parts one after the other, as bytes of their own. */
export function joined(parts: readonly Bytes[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

export type ByteWriter = {
  readonly put: (...parts: readonly Bytes[]) => void;
  /** What was put so far, as bytes of their own. */
  readonly written: () => Uint8Array<ArrayBuffer>;
};

/**
 * Copies each part as it comes, so what is kept of a file costs its size alone. A list of the parts would cost an
 * object for each, and a stranger may send a file of a million.
 */
export function byteWriter(room: number): ByteWriter {
  let bytes = new Uint8Array(room);
  let length = 0;
  const makeRoom = (needed: number) => {
    if (needed <= bytes.length) return;
    const more = new Uint8Array(Math.max(needed, bytes.length * 2));
    more.set(bytes);
    bytes = more;
  };
  return {
    put: (...parts) => {
      for (const part of parts) {
        makeRoom(length + part.length);
        bytes.set(part, length);
        length += part.length;
      }
    },
    written: () => bytes.slice(0, length),
  };
}
