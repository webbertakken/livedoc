import { describe, expect, it } from 'vitest';
import { PAGE_GAP, pagesOf, layOutPages, withPages, type Page } from './page';
import type { Element } from './index';

// docs/specs/034-text-documents/migration.md "Pages mode removed": a page's size, background and name, and the edits
// that carry its content.
const box = (id: string, cx: number, cy: number) =>
  ({
    id,
    type: 'shape',
    shape: 'square',
    x: cx - 10,
    y: cy - 10,
    width: 20,
    height: 20,
  }) as Element;
const centre = (el: Element) =>
  el.type === 'arrow' ? null : { x: el.x + el.width / 2, y: el.y + el.height / 2 };

describe('a page', () => {
  it('keeps its valid optional fields and drops the rest', () => {
    const [page] = pagesOf({
      pages: [
        {
          id: 'p',
          orientation: 'portrait',
          size: 'square',
          background: { fill: { kind: 'solid', color: 'red' }, pattern: 'dots' },
          name: '  Launch  ',
        },
      ],
    });
    expect(page).toEqual({
      id: 'p',
      orientation: 'portrait',
      size: 'square',
      background: { pattern: 'dots' },
      name: 'Launch',
    });
  });

  it('normalises a gradient angle and drops an unknown size', () => {
    const [page] = pagesOf({
      pages: [
        {
          id: 'p',
          orientation: 'landscape',
          size: 'tabloid',
          background: { fill: { kind: 'gradient', from: '#fff', to: '#000000', angle: -20 } },
        },
      ],
    });
    expect(page).toEqual({
      id: 'p',
      orientation: 'landscape',
      background: { fill: { kind: 'gradient', from: '#fff', to: '#000000', angle: 340 } },
    });
  });

  it('lays mixed sizes out in a row, each centred on the axis', () => {
    const [a, b] = layOutPages([
      { id: 'a', orientation: 'portrait' },
      { id: 'b', orientation: 'portrait', size: 'square' },
    ]);
    expect(b!.rect.x).toBe(a!.rect.x + a!.rect.width + PAGE_GAP);
    expect(b!.rect.y).toBe(-540);
  });

  it('re-centres its content when its size changes, and moves the pages after it', () => {
    const pages: Page[] = [
      { id: 'a', orientation: 'portrait' },
      { id: 'b', orientation: 'portrait' },
    ];
    const [, b] = layOutPages(pages);
    const onB = box('x', b!.rect.x + b!.rect.width / 2, 0);
    const next = withPages({ elements: [onB], pages }, [
      { id: 'a', orientation: 'portrait', size: 'a3' },
      { id: 'b', orientation: 'portrait' },
    ]);
    const [, b2] = layOutPages(next.pages);
    expect(centre(next.elements[0]!)).toEqual({ x: b2!.rect.x + b2!.rect.width / 2, y: 0 });
  });
});
