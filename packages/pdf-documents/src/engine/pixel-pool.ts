// The pixel buffers the engine draws pictures into (docs/specs/035-pdf-documents/reading-surface.md "The pages"): a
// page's pixels, once on its canvas, come back and the next picture is drawn into them, so scrolling leaves no
// picture's worth of memory behind each page.

export type PixelPool = {
  /** Pixels for `bytes`: the smallest buffer kept that holds them and is at most twice their size, else a new one. */
  take: (bytes: number) => Uint8ClampedArray<ArrayBuffer>;
  /** Keeps `pixels`' buffer to draw into again; past the pool's limits the oldest kept is let go first. */
  give: (pixels: Uint8ClampedArray<ArrayBuffer>) => void;
  /** The bytes kept now. */
  bytes: () => number;
};

export function pixelPool(maxBuffers: number, maxBytes: number): PixelPool {
  // Oldest first.
  const kept: ArrayBuffer[] = [];
  let total = 0;
  const drop = (at: number) => {
    total -= kept[at]!.byteLength;
    kept.splice(at, 1);
  };
  return {
    take: (bytes) => {
      let best = -1;
      for (let at = 0; at < kept.length; at += 1) {
        const size = kept[at]!.byteLength;
        if (size < bytes || size > bytes * 2) continue;
        if (best === -1 || size < kept[best]!.byteLength) best = at;
      }
      if (best === -1) return new Uint8ClampedArray(bytes);
      const buffer = kept[best]!;
      drop(best);
      return new Uint8ClampedArray(buffer, 0, bytes);
    },
    give: (pixels) => {
      const { buffer } = pixels;
      // A buffer handed over and gone (its bytes moved elsewhere), one already kept, or one past the limit: not kept.
      if (buffer.byteLength === 0 || buffer.byteLength > maxBytes || kept.includes(buffer)) return;
      kept.push(buffer);
      total += buffer.byteLength;
      while (kept.length > maxBuffers || total > maxBytes) drop(0);
    },
    bytes: () => total,
  };
}
