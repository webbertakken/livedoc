// Downsampling a picture (docs/specs/035-pdf-documents/document-tools.md "Balanced, in the file"): each new pixel the
// average of the pixels it covers, a pixel partly covered counted by its share, so no pixel is dropped and none counts
// twice. Pure: interleaved channels in, interleaved channels out; the size asked is the caller's to keep in proportion.

/** A picture's pixels: `channels` bytes a pixel, row after row, from the top. */
export type Pixels = {
  readonly data: Uint8Array;
  readonly width: number;
  readonly height: number;
  readonly channels: number;
};

/** Each new pixel along one side: the old pixels it covers, and by how much of each. */
function spans(from: number, to: number): { first: number; weights: number[] }[] {
  const step = from / to;
  return Array.from({ length: to }, (_, at) => {
    const start = at * step;
    const end = start + step;
    const first = Math.floor(start);
    const weights: number[] = [];
    for (let old = first; old < Math.min(Math.ceil(end), from); old += 1)
      weights.push((Math.min(end, old + 1) - Math.max(start, old)) / step);
    return { first, weights };
  });
}

/** `pixels` made `width` by `height`, no larger than they are; as they are where that is their size. */
export function downsample(pixels: Pixels, width: number, height: number): Pixels {
  const { data, channels } = pixels;
  if (width >= pixels.width && height >= pixels.height) return pixels;
  const across = spans(pixels.width, Math.max(1, Math.min(width, pixels.width)));
  const down = spans(pixels.height, Math.max(1, Math.min(height, pixels.height)));
  // Across first, into a row of sums a new column each; then down, into the new rows.
  const narrow = new Float64Array(across.length * pixels.height * channels);
  for (let y = 0; y < pixels.height; y += 1)
    across.forEach(({ first, weights }, x) => {
      const into = (y * across.length + x) * channels;
      weights.forEach((weight, step) => {
        const from = (y * pixels.width + first + step) * channels;
        for (let c = 0; c < channels; c += 1) narrow[into + c]! += data[from + c]! * weight;
      });
    });
  const out = new Uint8Array(across.length * down.length * channels);
  down.forEach(({ first, weights }, y) => {
    for (let x = 0; x < across.length; x += 1)
      for (let c = 0; c < channels; c += 1) {
        let sum = 0;
        weights.forEach((weight, step) => {
          sum += narrow[((first + step) * across.length + x) * channels + c]! * weight;
        });
        out[(y * across.length + x) * channels + c] = Math.round(sum);
      }
  });
  return { data: out, width: across.length, height: down.length, channels };
}
