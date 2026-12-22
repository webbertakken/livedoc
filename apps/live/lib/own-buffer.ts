/**
 * A view's own bytes as an ArrayBuffer: its buffer where the view is all of it, else a copy of just the view. A view
 * onto part of a larger buffer (the engine's writer answers one onto 64 KiB) never hands on the rest of that buffer.
 */
export function ownBuffer(bytes: Uint8Array): ArrayBuffer {
  const whole =
    bytes.buffer instanceof ArrayBuffer &&
    bytes.byteOffset === 0 &&
    bytes.byteLength === bytes.buffer.byteLength;
  return whole ? bytes.buffer : bytes.slice().buffer;
}
