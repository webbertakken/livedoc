// One page as an export draws it (docs/specs/034-text-documents/migration.md "Pages mode removed"): exactly its
// sheet. The frame is the page's rect with no padding; the background is the page's own paint (the paper exports
// white): a fill, a gradient, a picture with its overlay, and a pattern; the elements are those that reach onto
// the page, cut off at its edges by the frame itself; and every element without colours of its own is inked for the
// page. The background is one SVG fragment, so the editor's SVG export, its PNG / PDF rasteriser and an agent's
// preview (apps/mcp) paint the same. Pure.
import { markup } from '@livedoc/icons/markup-tag';
import { pageImageOverlayColor, pageImageTone } from './page-image';
import type { PageImageFill } from './page-image';
import { r2, xmlEscape } from './svg-render-primitives';

/**
 * The page's picture as SVG in canvas coordinates: its tone, the picture cropped to cover the rect
 * (when its bytes are at hand as `href`), then its overlay. Ids are prefixed with `id`.
 */
export function pageImageSvg(
  fill: PageImageFill,
  rect: { x: number; y: number; width: number; height: number },
  href: string | undefined,
  id: string,
): string {
  const box = markup`x="${r2(rect.x)}" y="${r2(rect.y)}" width="${r2(rect.width)}" height="${r2(rect.height)}"`;
  // Under it all, the picture's tone: what shows where its bytes cannot be read.
  const parts = [markup`<rect ${box} fill="${xmlEscape(pageImageTone({ tone: fill.tone }))}"/>`];
  if (href) {
    const align =
      fill.position === 'top' ? 'xMidYMin' : fill.position === 'bottom' ? 'xMidYMax' : 'xMidYMid';
    parts.push(
      markup`<image ${box} href="${xmlEscape(href)}" preserveAspectRatio="${align} slice"/>`,
    );
  }
  const o = fill.overlay;
  if (o) {
    const colour = xmlEscape(pageImageOverlayColor(o));
    if (o.kind === 'fade') {
      parts.push(
        markup`<defs><linearGradient id="${id}-fade" x1="0" y1="0" x2="0" y2="1">` +
          markup`<stop offset="0" stop-color="${colour}" stop-opacity="0"/>` +
          markup`<stop offset="1" stop-color="${colour}" stop-opacity="${r2(o.strength)}"/>` +
          `</linearGradient></defs>`,
        markup`<rect ${box} fill="url(#${id}-fade)"/>`,
      );
    } else {
      parts.push(markup`<rect ${box} fill="${colour}" fill-opacity="${r2(o.strength)}"/>`);
    }
  }
  return parts.join('');
}
