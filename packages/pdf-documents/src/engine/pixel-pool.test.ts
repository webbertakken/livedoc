// docs/specs/035-pdf-documents/reading-surface.md "The pages": a picture's pixels come back to the engine and the
// next picture is drawn into them; the pool keeps PDF_PIXEL_POOL_BUFFERS, PDF_PIXEL_POOL_BYTES in all.
import { describe, expect, it } from 'vitest';
import { pixelPool } from './pixel-pool';

describe('pixelPool', () => {
  it('makes new pixels while it keeps none', () => {
    const pool = pixelPool(4, 1024);
    const pixels = pool.take(64);
    expect(pixels.length).toBe(64);
    expect(pool.bytes()).toBe(0);
  });

  it('draws the next picture into pixels given back, a view of exactly the size asked', () => {
    const pool = pixelPool(4, 1024);
    const first = pool.take(64);
    pool.give(first);
    expect(pool.bytes()).toBe(64);
    const again = pool.take(40);
    expect(again.buffer).toBe(first.buffer);
    expect(again.length).toBe(40);
    expect(pool.bytes()).toBe(0);
  });

  it('takes the smallest buffer that holds the picture, never one more than twice its size', () => {
    const pool = pixelPool(4, 1024);
    const [small, middle, large] = [pool.take(40), pool.take(64), pool.take(200)];
    for (const pixels of [large, middle, small]) pool.give(pixels);
    expect(pool.take(50).buffer).toBe(middle.buffer);
    expect(pool.take(90).length).toBe(90);
    expect(pool.bytes()).toBe(240);
    expect(pool.take(30).buffer).toBe(small.buffer);
  });

  it('lets the oldest go past its count or its bytes, and never keeps one past its bytes', () => {
    const pool = pixelPool(2, 100);
    const [a, b, c] = [pool.take(30), pool.take(30), pool.take(30)];
    pool.give(a);
    pool.give(b);
    pool.give(c);
    expect(pool.bytes()).toBe(60);
    expect(pool.take(30).buffer).toBe(b.buffer);
    pool.give(pool.take(80));
    expect(pool.bytes()).toBe(80);
    pool.give(new Uint8ClampedArray(101));
    expect(pool.bytes()).toBe(80);
  });

  it('keeps no buffer twice, nor one whose bytes have gone', () => {
    const pool = pixelPool(4, 1024);
    const pixels = pool.take(16);
    pool.give(pixels);
    pool.give(pixels);
    expect(pool.bytes()).toBe(16);
    const moved = new Uint8ClampedArray(16);
    structuredClone(moved.buffer, { transfer: [moved.buffer] });
    pool.give(moved);
    expect(pool.bytes()).toBe(16);
  });
});
