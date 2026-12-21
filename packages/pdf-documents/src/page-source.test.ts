// live-editing-and-storage.md "The layout": An inserted page; organising-pages.md "Limits".
import { describe, expect, it } from 'vitest';
import { PDF_MAX_PAGES, PDF_MAX_PAGE_POINTS, PDF_MIN_PAGE_POINTS } from './limits';
import { PageSource } from './page-source';

const KEY = 'a'.repeat(64);

describe('PageSource', () => {
  it('reads a copy of a page by its name and a blank page by its size', () => {
    expect(PageSource.parse({ page: 'p:4' })).toEqual({ page: 'p:4' });
    expect(PageSource.parse({ page: 'n:abc' })).toEqual({ page: 'n:abc' });
    expect(PageSource.parse({ size: [595, 842] })).toEqual({ size: [595, 842] });
  });

  it('reads a page of another file by its blob and its place in it', () => {
    expect(PageSource.parse({ file: KEY, index: 0 })).toEqual({ file: KEY, index: 0 });
    expect(PageSource.parse({ file: KEY, index: PDF_MAX_PAGES - 1 })).toEqual({
      file: KEY,
      index: PDF_MAX_PAGES - 1,
    });
  });

  it('reads a source that is none as none', () => {
    for (const value of [
      null,
      'p:4',
      { page: 'page four' },
      { size: [595] },
      { size: [595, 842, 1] },
      { size: [PDF_MIN_PAGE_POINTS - 1, 842] },
      { size: [595, PDF_MAX_PAGE_POINTS + 1] },
      { size: [595, Number.NaN] },
      { size: '595x842' },
      { file: 'scan.pdf', index: 0 },
      { file: KEY },
      { file: KEY, index: -1 },
      { file: KEY, index: 1.5 },
      { file: KEY, index: PDF_MAX_PAGES },
      { file: KEY, index: '0' },
    ])
      expect(PageSource.parse(value)).toBeNull();
  });

  it('cuts a blank page’s sides into the range a page may have', () => {
    expect(PageSource.blank(0, 1e9)).toEqual({
      size: [PDF_MIN_PAGE_POINTS, PDF_MAX_PAGE_POINTS],
    });
  });
});
