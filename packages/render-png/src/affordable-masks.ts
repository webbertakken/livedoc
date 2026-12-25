// What a broken line costs to rasterise (docs/specs/013-workspace/share-link-previews.md "What a card may cost"):
// resvg paints a masked line on a layer of its own as large as the line's box, clears it, paints the mask and
// multiplies the two. A few hundred lines across a board took a Worker ten seconds, where the lines alone take none.
// So a picture drawn on a server has a budget of layer pixels, spent on the shortest lines first; a long line past it
// is drawn whole. Pure text work on the renderer's own markup, which always writes a path's `d` first.

/** The layer pixels one picture may take: about half a second of a processor (17 million a second, measured). */
export const MASK_LAYER_PIXELS_MAX = 8_000_000;
// A mask of no size still sets a layer up: a quarter of a millisecond, in the same measure.
const MASK_BASE_PIXELS = 4_000;

const MASKED_PATH = /<path d="([^"]*)"([^>]*?) mask="url\(#[^"]*\)"/g;
const NUMBER = /-?\d*\.?\d+(?:e[+-]?\d+)?/gi;

function layerPixels(d: string, pixelsPerUnit: number): number {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  let isX = true;
  for (const [text] of d.matchAll(NUMBER)) {
    const n = Number(text);
    if (isX) [x0, x1] = [Math.min(x0, n), Math.max(x1, n)];
    else [y0, y1] = [Math.min(y0, n), Math.max(y1, n)];
    isX = !isX;
  }
  const area = Math.max(0, x1 - x0) * Math.max(0, y1 - y0) * pixelsPerUnit ** 2;
  return MASK_BASE_PIXELS + (Number.isFinite(area) ? area : 0);
}

/** The drawing with as many of its lines' breaks as `most` layer pixels pay for, at `pixelsPerUnit`. */
export function withAffordableMasks(
  svg: string,
  pixelsPerUnit: number,
  most: number = MASK_LAYER_PIXELS_MAX,
): string {
  const costs = Array.from(svg.matchAll(MASKED_PATH), (m) => layerPixels(m[1]!, pixelsPerUnit));
  if (costs.reduce((sum, cost) => sum + cost, 0) <= most) return svg;
  let spent = 0;
  const paid = new Set(
    costs
      .map((cost, line) => ({ cost, line }))
      .sort((a, b) => a.cost - b.cost)
      .filter(({ cost }) => (spent += cost) <= most)
      .map(({ line }) => line),
  );
  console.info('[render-png] lines drawn whole', { lines: costs.length, broken: paid.size });
  let line = 0;
  return svg.replace(MASKED_PATH, (whole) =>
    paid.has(line++) ? whole : whole.slice(0, whole.lastIndexOf(' mask="')),
  );
}
