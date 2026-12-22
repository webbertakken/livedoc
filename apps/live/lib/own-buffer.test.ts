// docs/specs/035-pdf-documents/pdf-document.md: a file LiveDoc makes is the bytes it wrote, never the spare room of
// the buffer they were written into (the engine's writer answers a view onto a 64 KiB buffer).
import { describe, expect, it } from 'vitest';
import { ownBuffer } from './own-buffer';

describe('ownBuffer', () => {
  it('copies out a view onto part of a larger buffer', () => {
    const larger = new Uint8Array(64);
    larger.set([1, 2, 3], 4);
    const own = ownBuffer(larger.subarray(4, 7));
    expect(own.byteLength).toBe(3);
    expect([...new Uint8Array(own)]).toEqual([1, 2, 3]);
  });

  it('hands back a whole view’s own buffer without copying it', () => {
    const whole = new Uint8Array([1, 2, 3]);
    expect(ownBuffer(whole)).toBe(whole.buffer);
  });

  it('copies a view starting past its buffer’s start', () => {
    const larger = new Uint8Array([9, 1, 2]);
    expect([...new Uint8Array(ownBuffer(larger.subarray(1)))]).toEqual([1, 2]);
  });
});
