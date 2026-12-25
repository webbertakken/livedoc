// Headless SVG -> PNG rasterisation for inline MCP image content (docs/specs/015-api/mcp-server.md §5), through
// the shared Worker renderer (@livedoc/render-png/worker, which bundles the wasm and the Inter fonts). The SVG
// comes from the shared renderElementsToSvg in packages/document, so the MCP, the CLI and the in-app export draw the
// canvas identically.
import { bytesToBase64 } from '@livedoc/api-schema';
import { withAffordableMasks } from '@livedoc/render-png/affordable-masks';
import { workerPngRenderer as renderer } from '@livedoc/render-png/worker';
import { PREVIEW_MAX_SIDE_PX } from './preview-budget';

// How many preview pixels one unit of the drawing takes: its own size, unless that passes the longest side.
function previewScale(svg: string): number {
  const size = /^<svg [^>]*?width="([\d.]+)" height="([\d.]+)"/.exec(svg);
  return size ? Math.min(1, PREVIEW_MAX_SIDE_PX / Math.max(Number(size[1]), Number(size[2]))) : 1;
}

export async function svgToPngBase64(
  svg: string,
  // The faces the drawing uses beyond Inter (preview-fonts.ts), when they could be fetched.
  fonts: readonly Uint8Array[] = [],
): Promise<string> {
  const { png } = await renderer.renderPng(
    withAffordableMasks(svg, previewScale(svg)),
    1,
    PREVIEW_MAX_SIDE_PX,
    fonts,
  );
  return bytesToBase64(png);
}
