// @vitest-environment jsdom
import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { PageLink, PageMatrix } from '@livedoc/pdf-documents';
import { PdfPageLinkLooks } from './PdfPageLinkLooks';

// objects.md "Links": Look, Drawn.
const UPRIGHT: PageMatrix = [1, 0, 0, -1, 0, 792];
const link = (look: PageLink['look'], drawn = false): PageLink => ({
  id: 'o:5',
  rect: [72, 700, 172, 720],
  target: { kind: 'address', address: 'https://example.com/' },
  look,
  locked: false,
  drawn,
});

const draw = (links: readonly PageLink[]) =>
  render(<PdfPageLinkLooks matrix={UPRIGHT} width={612} height={792} links={links} />).container;

describe('PdfPageLinkLooks', () => {
  it('draws a visible link’s rectangle inside it, in its colour and width', () => {
    const shown = draw([link({ line: '#ff0000', lineWidth: 'medium', lineStyle: 'solid' })]);
    const line = shown.querySelector('[data-pdf-link-look="rectangle"]')!;
    // Inside the rectangle by half its 2-point width, as the page shows: y down from the top.
    expect(line.getAttribute('points')).toBe('73,91 171,91 171,73 73,73');
    expect(line.getAttribute('stroke')).toBe('#ff0000');
    expect(line.getAttribute('stroke-width')).toBe('2');
    expect(line.getAttribute('stroke-dasharray')).toBeNull();
  });

  it('dashes a dashed link, 3 points on and off, and underlines an underlined one along its bottom', () => {
    const dashed = draw([link({ line: '#000000', lineWidth: 'thin', lineStyle: 'dashed' })]);
    expect(dashed.querySelector('[data-pdf-link-look]')!.getAttribute('stroke-dasharray')).toBe(
      '3 3',
    );
    const under = draw([link({ line: '#000000', lineWidth: 'thick', lineStyle: 'underline' })]);
    const line = under.querySelector('[data-pdf-link-look="underline"]')!;
    expect([...['x1', 'y1', 'x2', 'y2'].map((at) => line.getAttribute(at))]).toEqual([
      '72',
      '90.5',
      '172',
      '90.5',
    ]);
  });

  it('draws no invisible link, nor one whose appearance the file holds, and nothing at all with none', () => {
    const look = { line: '#000000', lineWidth: 'thin', lineStyle: 'solid' } as const;
    expect(draw([link(null), link(look, true)]).querySelector('[data-pdf-link-look]')).toBeNull();
    expect(draw([link(null)]).querySelector('svg')).toBeNull();
  });
});
