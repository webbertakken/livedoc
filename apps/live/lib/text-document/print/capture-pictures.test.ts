// @vitest-environment jsdom
// docs/specs/034-text-documents/page-layout.md "Watermark": an SVG drawn as a picture loads nothing, so the images it
// draws by an address (an image watermark's picture) are given their bytes before it is drawn for the PDF.
import { describe, expect, it, vi } from 'vitest';
import { solidPng } from '@livedoc/office-packages/testing';
import { standaloneSvg, svgImagesInlined } from './capture-pictures';

const SVG = 'http://www.w3.org/2000/svg';

const svgWithImage = (href: string) => {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('width', '10');
  svg.setAttribute('height', '10');
  for (let n = 0; n < 2; n += 1) {
    const image = document.createElementNS(SVG, 'image');
    image.setAttribute('href', href);
    svg.append(image);
  }
  return svg;
};

describe('an SVG drawn as a picture', () => {
  it('draws the images it names by an address from their bytes, each read once', async () => {
    const png = solidPng(2, 2, [0, 0, 0]);
    const read = vi.fn(async () => png);
    const svg = svgWithImage('blob:logo');
    const inlined = await svgImagesInlined(svg, { read });
    expect(read).toHaveBeenCalledTimes(1);
    expect(inlined.get('blob:logo')).toMatch(/^data:image\/png;base64,/);
    const written = standaloneSvg(svg, inlined);
    expect(written).not.toContain('blob:logo');
    expect(written).toContain('href="data:image/png;base64,');
  });

  it('leaves an image already given its bytes as it is', async () => {
    const read = vi.fn();
    expect((await svgImagesInlined(svgWithImage('data:image/png;base64,AA'), { read })).size).toBe(
      0,
    );
    expect(read).not.toHaveBeenCalled();
  });
});
