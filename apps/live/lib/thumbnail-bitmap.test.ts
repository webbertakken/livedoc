// @vitest-environment jsdom

// A snapshot the server left to the browser is drawn once, one at a time (docs/specs/006-document/document-snapshots.md
// "Where the server leaves it to the browser").
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { snapshotBitmap, thumbnailSizeFor } from './thumbnail-bitmap';

const svg = (name: string, width = 960) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} 100" width="${width}" height="100"><!--${name}--></svg>`;

/** Each drawing as the browser is handed it, and the end of its decoding. */
let decoding: { markup: string; done: () => void; fail: () => void }[];
const drawImage = vi.fn();

beforeEach(() => {
  decoding = [];
  const markups = new Map<string, Blob>();
  URL.createObjectURL = vi.fn((blob: Blob) => {
    const url = `blob:${markups.size}`;
    markups.set(url, blob);
    return url;
  });
  URL.revokeObjectURL = vi.fn();
  HTMLImageElement.prototype.decode = async function decode(this: HTMLImageElement) {
    const markup = await markups.get(this.src)!.text();
    await new Promise<void>((done, fail) =>
      decoding.push({ markup, done, fail: () => fail(new Error('undecodable')) }),
    );
  };
  HTMLCanvasElement.prototype.getContext = vi.fn(() => ({ drawImage })) as never;
  HTMLCanvasElement.prototype.toBlob = function toBlob(done) {
    done(new Blob([`${this.width}x${this.height}`], { type: 'image/png' }));
  };
  window.requestIdleCallback = ((run: () => void) => {
    queueMicrotask(run);
    return 0;
  }) as never;
});
afterEach(() => vi.restoreAllMocks());

const started = (n: number) => vi.waitFor(() => expect(decoding).toHaveLength(n));

describe('snapshotBitmap', () => {
  it('draws the vector at the size of the picture and lets go of it', async () => {
    const bitmap = snapshotBitmap(svg('one'), 'small');
    await started(1);
    expect(decoding[0]!.markup).toMatch(/^<svg width="480" height="50" xmlns=/);
    decoding[0]!.done();
    expect(await (await bitmap)!.text()).toBe('480x50');
    expect(drawImage).toHaveBeenCalledWith(expect.any(HTMLImageElement), 0, 0, 480, 50);
    expect(URL.revokeObjectURL).toHaveBeenCalledExactlyOnceWith('blob:0');
  });

  it('draws one at a time, a large one before the small ones waiting', async () => {
    const all = [
      snapshotBitmap(svg('first'), 'small'),
      snapshotBitmap(svg('second'), 'small'),
      snapshotBitmap(svg('chosen'), 'large'),
    ];
    const order: string[] = [];
    for (let n = 1; n <= 3; n += 1) {
      await started(n);
      order.push(/<!--(\w+)-->/.exec(decoding[n - 1]!.markup)![1]!);
      decoding[n - 1]!.done();
    }
    await Promise.all(all);
    expect(order[0]).toBe('chosen');
    expect(order.slice(1)).toEqual(['first', 'second']);
  });

  it('answers nothing for one it cannot draw, and goes on to the next', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const broken = snapshotBitmap(svg('broken'), 'small');
    const next = snapshotBitmap(svg('next'), 'small');
    await started(1);
    decoding[0]!.fail();
    expect(await broken).toBeNull();
    expect(warn).toHaveBeenCalledOnce();
    await started(2);
    decoding[1]!.done();
    expect(await next).not.toBeNull();
    expect(await snapshotBitmap('<svg></svg>', 'small')).toBeNull();
  });

  it('takes its turn on a browser that never says it is idle', async () => {
    window.requestIdleCallback = undefined as never;
    const bitmap = snapshotBitmap(svg('one'), 'small');
    await started(1);
    decoding[0]!.done();
    expect(await bitmap).not.toBeNull();
  });
});

describe('thumbnailSizeFor', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('goes by the pixels of the screen the box stands on', () => {
    vi.stubGlobal('devicePixelRatio', 1);
    expect([56, 480, 672].map(thumbnailSizeFor)).toEqual(['small', 'small', 'large']);
    vi.stubGlobal('devicePixelRatio', 2);
    expect([56, 240, 320].map(thumbnailSizeFor)).toEqual(['small', 'small', 'large']);
  });
});
