// @vitest-environment jsdom
// docs/specs/029-sheets/files-and-print.md "Print", D701: the preview draws a page's charts and pictures among its
// items where the PDF draws them, each cut to the part that prints; a gallery image shows once read, never when broken.
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DrawnPage } from '@/lib/spreadsheet/print/print-page-items';
import { PrintItemsSvg } from './PrintPagePreview';
import { PrintImageAccessContext } from './PrintObjectView';

type BlobState = { status: string; src?: string };
const blob = vi.fn<(...args: unknown[]) => BlobState>();
vi.mock('@/hooks/persistence/useImageBlobUrl', () => ({
  useImageBlobUrl: (...args: unknown[]) => blob(...args),
}));

afterEach(cleanup);

const box = { x: 10, y: 20, width: 60, height: 30 };
const page: DrawnPage = {
  page: {
    width: 595,
    height: 842,
    items: [
      { kind: 'box', x: 0, y: 0, width: 5, height: 5, colour: '#ff0000' },
      { kind: 'box', x: 0, y: 800, width: 5, height: 5, colour: '#0000ff' },
    ],
  },
  faces: [],
  objects: [
    { id: 'img', draw: { kind: 'image', imageId: 'g1', fit: 'contain' }, box, clip: box },
    { id: 'chart', draw: { kind: 'chart', svg: '<svg/>' }, box, clip: { ...box, width: 20 } },
  ],
  objectsAt: 1,
};
const ACCESS = { ownerId: 'o', documentId: 'd', shareCode: 's' };

const drawn = () =>
  render(
    <PrintImageAccessContext.Provider value={ACCESS}>
      <PrintItemsSvg drawn={page} />
    </PrintImageAccessContext.Provider>,
  ).container;

describe('PrintObjectView', () => {
  it('draws the objects between the cells and the bands, each clipped, an image in proportion', () => {
    blob.mockReturnValue({ status: 'ready', src: 'blob:g1' });
    const svg = drawn().querySelector('svg')!;
    const kinds = [...svg.children].map((child) =>
      child.tagName === 'g' ? child.getAttribute('data-print-object') : child.tagName,
    );
    expect(kinds).toEqual(['rect', 'image', 'chart', 'rect']);
    const [image, chart] = svg.querySelectorAll('image');
    expect(image!.getAttribute('href')).toBe('blob:g1');
    expect(image!.getAttribute('preserveAspectRatio')).toBe('xMidYMid meet');
    expect(chart!.getAttribute('href')).toMatch(/^data:image\/svg\+xml/);
    expect(chart!.getAttribute('preserveAspectRatio')).toBe('none');
    expect(svg.querySelectorAll('clipPath rect')[1]!.getAttribute('width')).toBe('20');
    expect(blob).toHaveBeenCalledWith('o', 'g1', { documentId: 'd', shareCode: 's' });
  });

  it('shows nothing of an image that is loading or cannot be read', () => {
    blob.mockReturnValue({ status: 'broken' });
    expect(drawn().querySelectorAll('[data-print-object="image"]')).toHaveLength(0);
    cleanup();
    blob.mockReturnValue({ status: 'loading' });
    expect(drawn().querySelectorAll('[data-print-object="image"]')).toHaveLength(0);
  });
});
