import { describe, expect, it } from 'vitest';
import { pagesOf, pageKindOf, pageSizesFor } from './page';

// docs/specs/034-text-documents/migration.md "Pages mode removed", "A page", "Sizes": a slide page is
// always landscape, in a slide size.
describe('slide pages', () => {
  it('are read landscape in a slide size, whatever was stored, and never carry a flow', () => {
    const [p] = pagesOf({
      pages: [{ id: 's', orientation: 'portrait', size: 'a4', kind: 'slide', flow: 'f' }],
    });
    expect(p).toEqual({ id: 's', orientation: 'landscape', size: 'slide', kind: 'slide' });
    const [q] = pagesOf({
      pages: [
        { id: 's', orientation: 'landscape', size: 'slide-classic', kind: 'slide', name: 'Q' },
      ],
    });
    expect(q).toMatchObject({ size: 'slide-classic', name: 'Q', kind: 'slide' });
    expect(pageKindOf(q!)).toBe('slide');
  });

  it('offer only the slide sizes; an infographic page none of them', () => {
    expect(pageSizesFor('slide')).toEqual(['slide', 'slide-classic']);
    expect(pageSizesFor('article')).toEqual(['a4', 'letter', 'a3', 'square', 'social', 'wide']);
    expect(pageSizesFor('infographic')).toEqual(pageSizesFor('article'));
  });
});
