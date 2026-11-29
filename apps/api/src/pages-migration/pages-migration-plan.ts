// What the Pages migration's run does to one document (docs/specs/034-text-documents/migration.md "The run"), planned
// from its tabs as the room holds them: each article to become a text document (its title, the new document's name,
// the article itself, and where its first page was), each tab's pages and articles to go, and the refusals by name
// (a zone, a margin note, a page of a kind the run does not take). Then each tab as it lands: no pages, no articles, a
// Link card naming each article's text document where its first page was, opening in Structured, with the record the
// notice reads. Pure.
import {
  articleTitleOf,
  articlesOf,
  getBuiltInTheme,
  layOutPages,
  pagesOf,
  themeAccent,
  type ArticleFlow,
  type Element,
  type Tab,
} from '@livedoc/document';
import type { ArticleRefusal } from '@livedoc/text-documents';

/** A refusal by name: nothing of the document changes. */
export type PagesRunCheck = ArticleRefusal | 'kind';

/** One article to become a text document. */
export type PagesRunArticle = {
  readonly tabId: string;
  readonly articleId: string;
  readonly flow: ArticleFlow;
  // The text document's name: the article's title, else the document's name and "Article".
  readonly name: string;
  // The tab theme's accent, for an article that sets none.
  readonly accent: string;
  // The top-left corner of its first page, where its Link card goes; the canvas origin for an article with none.
  readonly at: { readonly x: number; readonly y: number };
};

export type PagesRunCounts = {
  readonly tabs: number;
  readonly articles: number;
  readonly articlePages: number;
  readonly infographicPages: number;
};

export type PagesRunPlan =
  | { readonly kind: 'none' }
  | { readonly kind: 'refused'; readonly check: PagesRunCheck; readonly tabId: string }
  | {
      readonly kind: 'run';
      readonly tabIds: readonly string[];
      readonly articles: readonly PagesRunArticle[];
      readonly counts: PagesRunCounts;
    };

/** What a landed tab records for the notice (migration.md "What a person sees"). */
export type PagesRetired = {
  readonly articles: readonly { readonly title: string; readonly documentId: string }[];
  readonly otherPages: number;
};

/** A text document the worker made for an article. */
export type PagesRunMade = {
  readonly articleId: string;
  readonly documentId: string;
  readonly name: string;
};

/** The page kinds the run takes: an article's, and an infographic's (D8). */
const TAKEN = new Set(['article', 'infographic']);
/** Where a Link card sits inside its page's corner, canvas px. */
export const PAGES_LINK_CARD_INSET = 48;
const LINK_CARD = { width: 280, height: 120 } as const;

type StoredTab = Pick<Tab, 'id' | 'elements'> & {
  readonly pages?: unknown;
  readonly articles?: unknown;
  readonly opensIn?: unknown;
  readonly theme?: Tab['theme'];
};

// The pages the tab stores: none where it stores none (pagesOf reads a tab without pages as one page).
const storedPages = (tab: StoredTab) =>
  Array.isArray(tab.pages) && tab.pages.length > 0 ? pagesOf(tab) : [];

const holdsPages = (tab: StoredTab) =>
  storedPages(tab).length > 0 || Object.keys(articlesOf(tab)).length > 0 || tab.opensIn === 'pages';

function articleNameOf(flow: ArticleFlow, documentName: string): string {
  const title = articleTitleOf(flow);
  return title === 'Untitled' ? `${documentName.trim() || 'Untitled'} Article` : title;
}

function refusalOf(flow: ArticleFlow): ArticleRefusal | null {
  if (flow.blocks.some((b) => b.type === 'zone')) return 'zones';
  const noted = flow.blocks.some((b) => 'runs' in b && b.runs.some((r) => r.note !== undefined));
  return noted ? 'notes' : null;
}

export function planPagesRun(tabs: readonly StoredTab[], documentName: string): PagesRunPlan {
  const tabIds: string[] = [];
  const articles: PagesRunArticle[] = [];
  let articlePages = 0;
  let infographicPages = 0;
  for (const tab of tabs) {
    if (!holdsPages(tab)) continue;
    const pages = storedPages(tab);
    const odd = pages.find((p) => !p.kind || !TAKEN.has(p.kind));
    if (odd) return { kind: 'refused', check: 'kind', tabId: tab.id };
    // Notes on the canvas are margin notes' threads (article-notes.ts), refused with the article.
    const noteThreads = (tab.elements ?? []).some(
      (el) =>
        el.type === 'annotation' &&
        typeof (el as { articleNote?: unknown }).articleNote === 'string',
    );
    if (noteThreads) return { kind: 'refused', check: 'notes', tabId: tab.id };
    const laid = layOutPages(pages);
    const accent = themeAccent(getBuiltInTheme(tab.theme, 'light'));
    for (const [articleId, flow] of Object.entries(articlesOf(tab))) {
      const refused = refusalOf(flow);
      if (refused) return { kind: 'refused', check: refused, tabId: tab.id };
      const first = laid.find((p) => p.flow === articleId);
      articles.push({
        tabId: tab.id,
        articleId,
        flow,
        name: articleNameOf(flow, documentName),
        accent,
        at: first
          ? { x: first.rect.x + PAGES_LINK_CARD_INSET, y: first.rect.y + PAGES_LINK_CARD_INSET }
          : { x: 0, y: 0 },
      });
    }
    articlePages += pages.filter((p) => p.kind === 'article').length;
    infographicPages += pages.filter((p) => p.kind === 'infographic').length;
    tabIds.push(tab.id);
  }
  if (tabIds.length === 0) return { kind: 'none' };
  return {
    kind: 'run',
    tabIds,
    articles,
    counts: { tabs: tabIds.length, articles: articles.length, articlePages, infographicPages },
  };
}

/**
 * A tab as the run lands it: its pages and articles gone (every element stays where it is), a Link card to each of its
 * articles' text documents where the article's first page was, opening in Structured, and what became of its pages.
 */
export function landedPagesTab<T extends StoredTab>(
  tab: T,
  articles: readonly PagesRunArticle[],
  made: ReadonlyMap<string, PagesRunMade>,
  newId: () => string,
): Omit<T, 'pages' | 'articles' | 'opensIn' | 'pageOrientation'> & { pagesRetired: PagesRetired } {
  const own = articles.filter((a) => a.tabId === tab.id);
  const cards: Element[] = own.map((a) => {
    const doc = made.get(a.articleId)!;
    return {
      id: newId(),
      type: 'link-card',
      x: a.at.x,
      y: a.at.y,
      width: LINK_CARD.width,
      height: LINK_CARD.height,
      label: doc.name,
      link: { kind: 'document', documentId: doc.documentId, name: doc.name },
    } as Element;
  });
  const pages = storedPages(tab);
  const {
    pages: _pages,
    articles: _articles,
    opensIn,
    pageOrientation: _orientation,
    ...rest
  } = tab as T & { pageOrientation?: unknown };
  void _pages;
  void _articles;
  void _orientation;
  return {
    ...rest,
    // A tab that opened in another mode keeps it; one that opened in Pages opens in Structured (absent).
    ...(opensIn !== undefined && opensIn !== 'pages' ? { opensIn } : {}),
    elements: [...(tab.elements ?? []), ...cards],
    pagesRetired: {
      articles: own.map((a) => ({
        title: made.get(a.articleId)!.name,
        documentId: made.get(a.articleId)!.documentId,
      })),
      otherPages: pages.filter((p) => p.kind !== 'article').length,
    },
  } as Omit<T, 'pages' | 'articles' | 'opensIn' | 'pageOrientation'> & {
    pagesRetired: PagesRetired;
  };
}
