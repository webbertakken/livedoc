import { describe, expect, it } from 'vitest';
import { pagesOf, pageKindOf, pageSizeChoices, pageSizesFor } from './page';

// docs/specs/034-text-documents/migration.md "Pages mode removed": the 1024 artboard, its safe area, no pattern.
describe('logo pages', () => {
  it('are read as the artboard whatever size was stored, dropping a pattern and a flow', () => {
    const [p] = pagesOf({
      pages: [
        {
          id: 'l',
          orientation: 'landscape',
          size: 'a3',
          kind: 'logo',
          flow: 'f',
          name: 'Mark',
          background: { fill: { kind: 'solid', color: '#112233' }, pattern: 'dots' },
        },
      ],
    });
    expect(p).toEqual({
      id: 'l',
      orientation: 'portrait',
      size: 'logo',
      kind: 'logo',
      name: 'Mark',
      background: { fill: { kind: 'solid', color: '#112233' } },
    });
    expect(pageKindOf(p!)).toBe('logo');
  });

  it('drops a pattern-only background entirely', () => {
    const [p] = pagesOf({
      pages: [{ id: 'l', orientation: 'portrait', kind: 'logo', background: { pattern: 'grid' } }],
    });
    expect(p!.background).toBeUndefined();
  });

  it('keep the artboard to themselves: another page stored in it is read as A4', () => {
    const [p] = pagesOf({ pages: [{ id: 'a', orientation: 'portrait', size: 'logo' }] });
    expect(p!.size).toBeUndefined();
    const [s] = pagesOf({
      pages: [{ id: 's', orientation: 'portrait', size: 'logo', kind: 'slide' }],
    });
    expect(s!.size).toBe('slide');
  });

  it('offer only the artboard, and no other kind offers it', () => {
    expect(pageSizesFor('logo')).toEqual(['logo']);
    for (const kind of ['infographic', 'article', 'slide'] as const) {
      expect(pageSizesFor(kind)).not.toContain('logo');
    }
  });
});

// docs/specs/034-text-documents/migration.md "Pages mode removed": no two size tiles of one shape.
describe('pageSizeChoices', () => {
  it('never offers a slide size on an infographic page, unless it is still on one', () => {
    const landscape = { orientation: 'landscape' as const };
    expect(pageSizeChoices(landscape)).toContain('wide');
    expect(pageSizeChoices(landscape)).not.toContain('slide');
    // A page made on the Slide size keeps that tile, in Widescreen's place (one 16:9 tile).
    expect(pageSizeChoices({ ...landscape, size: 'slide' })).toContain('slide');
    expect(pageSizeChoices({ ...landscape, size: 'slide' })).not.toContain('wide');
    expect(pageSizeChoices({ orientation: 'portrait' })).toEqual(pageSizesFor('infographic'));
  });

  it('puts Fit to Content first on a page already in it', () => {
    expect(pageSizeChoices({ orientation: 'portrait', size: 'fit' })[0]).toBe('fit');
  });
});
