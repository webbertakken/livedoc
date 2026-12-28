// A snapshot's SVG as a bitmap of one size (docs/specs/006-document/document-snapshots.md "Pictures"), through the shared
// resvg renderer, or null for one the renderer would draw wrong or that would not fit in a Worker. Its own module because
// it reaches the renderer's wasm, which plain node cannot load: imported on first use, and mocked by the tests.
import { pictureFit, type ThumbnailSize } from '@livedoc/api-schema';
import { withAffordableMasks } from '@livedoc/render-png/affordable-masks';
import { drawnRight } from '@livedoc/render-png/drawn-right';

/**
 * The longest SVG drawn here, in characters: the renderer holds about 13 MB for each million (measured), and a Worker has
 * 128 MB. Safe range: up to 5 million.
 */
export const PNG_SOURCE_MAX = 3_000_000;

export async function thumbnailPng(svg: string, size: ThumbnailSize): Promise<Uint8Array | null> {
  const fit = svg.length > PNG_SOURCE_MAX ? null : pictureFit(svg, size);
  if (!fit) return null;
  const { workerFaceCovers, workerPngRenderer } = await import('@livedoc/render-png/worker');
  if (!drawnRight(svg, fit.scale, workerFaceCovers)) return null;
  const { png } = await workerPngRenderer.renderPng(withAffordableMasks(svg, fit.scale), fit.scale);
  return png;
}
