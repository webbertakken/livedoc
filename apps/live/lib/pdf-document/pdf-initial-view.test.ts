// docs/specs/035-pdf-documents/document-tools.md "Initial view": the zoom's list and its values, the page as a number,
// and the zoom LiveDoc opens at (Default as Fit width).
import { describe, expect, it } from 'vitest';
import { PageName } from '@livedoc/pdf-documents';
import {
  INITIAL_DISPLAY_WORDS,
  initialPageNumber,
  initialZoomChoices,
  initialZoomOf,
  initialZoomValue,
  pdfInitialZoom,
} from './pdf-initial-view';
import { PDF_ZOOM_MENU_PERCENTS } from './pdf-menus';

describe('the initial view’s words', () => {
  it('lists Default, the fits, then View > Zoom’s percentages', () => {
    const choices = initialZoomChoices('default');
    expect(choices.slice(0, 3).map(([, words]) => words)).toEqual([
      'Default',
      'Fit width',
      'Fit page',
    ]);
    expect(choices.slice(3).map(([, words]) => words)).toEqual(
      PDF_ZOOM_MENU_PERCENTS.map((percent) => `${percent.toLocaleString('en-GB')}%`),
    );
  });

  it('lists a file’s own zoom in its place, past the last too', () => {
    const words = (held: number) => initialZoomChoices(held).map(([, text]) => text);
    expect(words(0.333)).toContain('33.3%');
    expect(words(64).at(-1)).toBe('6,400%');
    expect(words(1)).toEqual(initialZoomChoices('default').map(([, text]) => text));
  });

  it('reads a list value back as its zoom, Default where it is none', () => {
    for (const zoom of ['default', 'fit-width', 'fit-page', 1.25] as const)
      expect(initialZoomOf(initialZoomValue(zoom))).toBe(zoom);
    expect(initialZoomOf('900')).toBe('default');
  });

  it('opens Default at Fit width, the rest as they are', () => {
    expect(pdfInitialZoom('default')).toBe('fit-width');
    expect(pdfInitialZoom('fit-page')).toBe('fit-page');
    expect(pdfInitialZoom(2)).toBe(2);
  });

  it('numbers the page by its place now, the first where it is none or gone', () => {
    const pages = [3, 4].map((n) => ({ name: PageName.ofObject(n) }));
    expect(initialPageNumber('p:4', pages)).toBe(2);
    expect(initialPageNumber(null, pages)).toBe(1);
    expect(initialPageNumber('p:9', pages)).toBe(1);
  });

  it('words the seven displays, Default first', () => {
    expect(Object.values(INITIAL_DISPLAY_WORDS)).toEqual([
      'Default',
      'Single page',
      'Continuous',
      'Two pages',
      'Two pages, continuous',
      'Two pages with cover page',
      'Two pages, continuous, with cover page',
    ]);
  });
});
