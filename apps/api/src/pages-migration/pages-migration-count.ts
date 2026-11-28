// What the Pages migration would do to one document (docs/specs/034-text-documents/migration.md "Running it"), as
// counts: the pages of each kind, the articles with their blocks and zones, the margin notes, and the text documents
// the run would make (one an article, fork D4). Pure, and tolerant of stored data in any shape: what is not what it
// should be counts as none of it. Never content.

/** The most tabs a document's dry run reads (its tab order is read in one query), as the Sheets migration's. */
export const PAGES_DRY_TABS_MAX = 10_000;

/** A stored tab as far as the count reads it. */
export type PagesTab = {
  readonly elements?: unknown;
  readonly pages?: unknown;
  readonly articles?: unknown;
  readonly opensIn?: unknown;
};

export type PagesMigrationCounts = {
  readonly tabsWithPages: number;
  readonly tabsOpeningInPages: number;
  readonly pagesUnchosen: number;
  readonly pagesInfographic: number;
  readonly pagesArticle: number;
  readonly pagesSlide: number;
  readonly pagesLogo: number;
  readonly pagesWireframe: number;
  readonly articles: number;
  readonly articleBlocks: number;
  readonly objectZones: number;
  readonly drawingZones: number;
  readonly noteThreads: number;
  readonly textDocuments: number;
};

/** Each count's column in D1's `pages_migration_plans`, in the table's order. */
export const PAGES_COUNT_COLUMNS = {
  tabsWithPages: 'tabs_with_pages',
  tabsOpeningInPages: 'tabs_opening_in_pages',
  pagesUnchosen: 'pages_unchosen',
  pagesInfographic: 'pages_infographic',
  pagesArticle: 'pages_article',
  pagesSlide: 'pages_slide',
  pagesLogo: 'pages_logo',
  pagesWireframe: 'pages_wireframe',
  articles: 'articles',
  articleBlocks: 'article_blocks',
  objectZones: 'object_zones',
  drawingZones: 'drawing_zones',
  noteThreads: 'note_threads',
  textDocuments: 'text_documents',
} as const satisfies Record<keyof PagesMigrationCounts, string>;

/** `pages` when any tab holds a page or an article or opens in Pages; else `none`. */
export type PagesMigrationPlan = {
  readonly kind: 'none' | 'pages';
  readonly counts: PagesMigrationCounts;
};

/**
 * A room's answer: the plan, and the room's own Durable Object id, so the operator can read that room's writes in its
 * sweep minute apart from every other room's in Cloudflare's analytics.
 */
export type PagesRoomPlan = PagesMigrationPlan & { readonly room: string };

export const NO_PAGES_COUNTS: PagesMigrationCounts = {
  tabsWithPages: 0,
  tabsOpeningInPages: 0,
  pagesUnchosen: 0,
  pagesInfographic: 0,
  pagesArticle: 0,
  pagesSlide: 0,
  pagesLogo: 0,
  pagesWireframe: 0,
  articles: 0,
  articleBlocks: 0,
  objectZones: 0,
  drawingZones: 0,
  noteThreads: 0,
  textDocuments: 0,
};

const PAGE_KIND_COUNT = {
  infographic: 'pagesInfographic',
  article: 'pagesArticle',
  slide: 'pagesSlide',
  logo: 'pagesLogo',
  wireframe: 'pagesWireframe',
} as const satisfies Record<string, keyof PagesMigrationCounts>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const recordsOf = (value: unknown): Record<string, unknown>[] =>
  Array.isArray(value) ? value.filter(isRecord) : [];

export function countPagesMigration(tabs: readonly PagesTab[]): PagesMigrationPlan {
  const counts: Record<keyof PagesMigrationCounts, number> = { ...NO_PAGES_COUNTS };
  for (const tab of tabs) {
    const pages = recordsOf(tab.pages);
    if (pages.length > 0) counts.tabsWithPages += 1;
    if (tab.opensIn === 'pages') counts.tabsOpeningInPages += 1;
    for (const page of pages) {
      const kind = typeof page.kind === 'string' ? page.kind : undefined;
      const key =
        kind && Object.hasOwn(PAGE_KIND_COUNT, kind)
          ? PAGE_KIND_COUNT[kind as keyof typeof PAGE_KIND_COUNT]
          : null;
      if (key) counts[key] += 1;
      else counts.pagesUnchosen += 1;
    }
    const articles = isRecord(tab.articles) ? Object.values(tab.articles) : [];
    counts.articles += articles.length;
    for (const flow of articles) {
      const blocks = isRecord(flow) ? recordsOf(flow.blocks) : [];
      counts.articleBlocks += blocks.length;
      for (const block of blocks) {
        if (block.type !== 'zone') continue;
        if (block.zone === 'object') counts.objectZones += 1;
        else if (block.zone === 'drawing') counts.drawingZones += 1;
      }
    }
    counts.noteThreads += recordsOf(tab.elements).filter(
      (el) => el.type === 'annotation' && typeof el.articleNote === 'string',
    ).length;
  }
  counts.textDocuments = counts.articles;
  const kind =
    counts.tabsWithPages + counts.tabsOpeningInPages + counts.articles > 0 ? 'pages' : 'none';
  return { kind, counts };
}
