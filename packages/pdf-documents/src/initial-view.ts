// A PDF's initial view (docs/specs/035-pdf-documents/document-tools.md "Initial view"): the page, zoom and page display
// a reader opens the file with, and whether its bookmarks panel shows; as the file holds it, as the live changes set
// its parts over it, and as the file's catalogue names each. Pure: the file's are read by the engine.
import { PDF_ZOOM_MAX, PDF_ZOOM_MIN } from './limits';
import { PageName } from './page-name';

/** The zoom a file opens at: the reader's own, fitted, or a scale (1 is 100%). */
export type InitialZoom = 'default' | 'fit-width' | 'fit-page' | number;

/** The page displays, in the list's order, Default first. */
export const INITIAL_DISPLAYS = [
  'default',
  'single',
  'continuous',
  'two',
  'two-continuous',
  'two-cover',
  'two-continuous-cover',
] as const;
export type InitialDisplay = (typeof INITIAL_DISPLAYS)[number];

/** Each display but Default as the catalogue's `PageLayout` names it. */
const LAYOUT_OF: Readonly<Record<Exclude<InitialDisplay, 'default'>, string>> = {
  single: 'SinglePage',
  continuous: 'OneColumn',
  two: 'TwoPageLeft',
  'two-continuous': 'TwoColumnLeft',
  'two-cover': 'TwoPageRight',
  'two-continuous-cover': 'TwoColumnRight',
};

/** The initial view as shown: the page by name (null the first), the zoom, the display, and the bookmarks panel. */
export type InitialView = {
  readonly page: PageName | null;
  readonly zoom: InitialZoom;
  readonly display: InitialDisplay;
  readonly panel: boolean;
};

/** The parts the live changes set, each a key of the `initialView` entry. */
export type InitialViewSet = {
  readonly page?: PageName;
  readonly zoom?: InitialZoom;
  readonly display?: InitialDisplay;
  readonly panel?: boolean;
};

/** The `document` root's entry holding the initial view's parts set. */
export const INITIAL_VIEW_ENTRY = 'initialView';

const PARTS = ['page', 'zoom', 'display', 'panel'] as const;

export const InitialView = {
  /** A file with no initial view of its own: page 1, the reader's zoom and display, no panel. */
  none: (): InitialView => ({ page: null, zoom: 'default', display: 'default', panel: false }),
  /** A scale kept within the zoom's limits. */
  clampScale: (scale: number): number => Math.min(PDF_ZOOM_MAX, Math.max(PDF_ZOOM_MIN, scale)),
  /** The zoom a value is; null where it is none. */
  parseZoom: (value: unknown): InitialZoom | null => {
    if (value === 'default' || value === 'fit-width' || value === 'fit-page') return value;
    return typeof value === 'number' &&
      Number.isFinite(value) &&
      value >= PDF_ZOOM_MIN &&
      value <= PDF_ZOOM_MAX
      ? value
      : null;
  },
  /** The display a value is; null where it is none. */
  parseDisplay: (value: unknown): InitialDisplay | null =>
    INITIAL_DISPLAYS.find((display) => display === value) ?? null,
  /** The parts an entry sets: each one that is its part's value; anything else read as unset. */
  parseSet: (entry: Readonly<Record<string, unknown>>): InitialViewSet => {
    const page = PageName.parse(entry.page);
    const zoom = InitialView.parseZoom(entry.zoom);
    const display = InitialView.parseDisplay(entry.display);
    return {
      ...(page ? { page } : {}),
      ...(zoom !== null ? { zoom } : {}),
      ...(display ? { display } : {}),
      ...(typeof entry.panel === 'boolean' ? { panel: entry.panel } : {}),
    };
  },
  /** Whether nothing is set. */
  isNone: (set: InitialViewSet): boolean => PARTS.every((part) => set[part] === undefined),
  /** The view shown: the file's, each part set over it. */
  shown: (read: InitialView, set: InitialViewSet): InitialView => ({ ...read, ...set }),
  /** The parts that differ from `before` to `after`; a page back to the first is set as that page by name. */
  delta: (before: InitialView, after: InitialView): InitialViewSet => ({
    ...(after.page !== before.page && after.page ? { page: after.page } : {}),
    ...(after.zoom !== before.zoom ? { zoom: after.zoom } : {}),
    ...(after.display !== before.display ? { display: after.display } : {}),
    ...(after.panel !== before.panel ? { panel: after.panel } : {}),
  }),
  /** The catalogue's `PageLayout` for a display; null for Default. */
  layoutOf: (display: InitialDisplay): string | null =>
    display === 'default' ? null : LAYOUT_OF[display],
  /** The display a `PageLayout` names; Default where it names none LiveDoc lists. */
  displayOfLayout: (layout: string | null): InitialDisplay =>
    (Object.entries(LAYOUT_OF) as [InitialDisplay, string][]).find(
      ([, name]) => name === layout,
    )?.[0] ?? 'default',
} as const;
