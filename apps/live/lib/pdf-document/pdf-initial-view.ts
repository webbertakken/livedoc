// Properties' Initial view as words and choices (docs/specs/035-pdf-documents/document-tools.md "Initial view"): the
// zoom's list (Default, the fits, View > Zoom's percentages, and the file's own where it is none of them), the page
// displays, the page as a number, and the zoom LiveDoc opens at. Pure.
import {
  InitialView,
  type InitialDisplay,
  type InitialZoom,
  type PageName,
} from '@livedoc/pdf-documents';
import { PDF_ZOOM_MENU_PERCENTS } from './pdf-menus';
import type { PdfZoom } from './pdf-view';

export const PDF_INITIAL_VIEW_COPY = {
  title: 'Initial view',
  page: 'Page',
  zoom: 'Zoom',
  display: 'Page display',
  panel: 'Show the bookmarks panel',
  pageOf: (pages: number) => `of ${pages.toLocaleString('en-GB')}`,
} as const;

export const INITIAL_DISPLAY_WORDS: Readonly<Record<InitialDisplay, string>> = {
  default: 'Default',
  single: 'Single page',
  continuous: 'Continuous',
  two: 'Two pages',
  'two-continuous': 'Two pages, continuous',
  'two-cover': 'Two pages with cover page',
  'two-continuous-cover': 'Two pages, continuous, with cover page',
};

/** A zoom as the list's value: its name, or its scale as text. */
export const initialZoomValue = (zoom: InitialZoom): string =>
  typeof zoom === 'number' ? String(zoom) : zoom;

/** The zoom a list value is; Default where it is none. */
export const initialZoomOf = (value: string): InitialZoom =>
  InitialView.parseZoom(
    value === 'default' || value === 'fit-width' || value === 'fit-page' ? value : Number(value),
  ) ?? 'default';

const percentText = (scale: number): string =>
  `${(Math.round(scale * 10_000) / 100).toLocaleString('en-GB')}%`;

/** The zoom's list, `held` (the file's own) among View > Zoom's percentages where it is none of them. */
export function initialZoomChoices(held: InitialZoom): readonly (readonly [string, string])[] {
  const scales = PDF_ZOOM_MENU_PERCENTS.map((percent) => percent / 100);
  if (typeof held === 'number' && !scales.includes(held))
    scales.splice(
      scales.findIndex((scale) => scale > held) === -1
        ? scales.length
        : scales.findIndex((scale) => scale > held),
      0,
      held,
    );
  return [
    ['default', 'Default'],
    ['fit-width', 'Fit width'],
    ['fit-page', 'Fit page'],
    ...scales.map((scale) => [String(scale), percentText(scale)] as const),
  ];
}

/** The zoom LiveDoc opens at for an initial zoom: Default as its own, Fit width. */
export const pdfInitialZoom = (zoom: InitialZoom): PdfZoom =>
  zoom === 'default' ? 'fit-width' : zoom;

/** The page shown as a number from 1: the named page's place, the first where it is none or gone. */
export function initialPageNumber(
  page: PageName | null,
  pages: readonly { name: PageName }[],
): number {
  const at = pages.findIndex(({ name }) => name === page);
  return at === -1 ? 1 : at + 1;
}
