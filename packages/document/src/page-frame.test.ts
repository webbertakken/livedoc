import { describe, expect, it } from 'vitest';
import type { PageImageFill } from './page-image';
import { pageImageSvg } from './page-frame';

// docs/specs/034-text-documents/migration.md "Pages mode removed": one page as an export draws it, shared by the editor's exports
// and an agent's previews.
const fill = (over: Partial<PageImageFill> = {}): PageImageFill => ({
  kind: 'image',
  imageId: 'img-1',
  tone: '#203040',
  overlay: { kind: 'light', strength: 0.6 },
  ...over,
});

describe('a picture in an export', () => {
  const rect = { x: 0, y: 0, width: 100, height: 200 };

  it('embeds the picture cropped to cover, under its overlay', () => {
    const svg = pageImageSvg(fill({ position: 'bottom' }), rect, 'data:image/png;base64,AA==', 'p');
    expect(svg).toContain('<rect x="0" y="0" width="100" height="200" fill="#203040"/>');
    expect(svg).toContain('href="data:image/png;base64,AA==" preserveAspectRatio="xMidYMax slice"');
    expect(svg).toContain('fill="#ffffff" fill-opacity="0.6"');
    expect(svg.indexOf('<image')).toBeLessThan(svg.indexOf('fill-opacity'));
  });

  it('fades with a gradient, and paints the tone where the bytes are missing', () => {
    const svg = pageImageSvg(
      fill({ overlay: { kind: 'fade', strength: 0.7 } }),
      rect,
      undefined,
      'p',
    );
    expect(svg).not.toContain('<image');
    expect(svg).toContain('<linearGradient id="p-fade"');
    expect(svg).toContain('stop-opacity="0.7"');
  });
});
