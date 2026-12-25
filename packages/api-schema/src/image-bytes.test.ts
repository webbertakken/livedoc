// Bytes read and written for a picture (./image-bytes.ts).
import { describe, expect, it } from 'vitest';
import { asciiBytes, byteWriter } from './image-bytes';

describe('bytes written one after the other', () => {
  it('hold what was put, in its order', () => {
    const out = byteWriter(8);
    out.put(asciiBytes('ab'), Uint8Array.of(99));
    out.put([100]);
    expect(out.written()).toEqual(Uint8Array.from(asciiBytes('abcd')));
  });

  it('take more than the room they were given', () => {
    const out = byteWriter(0);
    out.put([1]);
    out.put([2, 3, 4], [5]);
    expect(out.written()).toEqual(Uint8Array.of(1, 2, 3, 4, 5));
  });

  it('stay as they were read when more is put', () => {
    const out = byteWriter(2);
    out.put([1]);
    const first = out.written();
    out.put([2]);
    expect(first).toEqual(Uint8Array.of(1));
  });
});
