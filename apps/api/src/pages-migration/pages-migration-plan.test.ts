import { describe, expect, it } from 'vitest';
import { layOutPages, pagesOf, type ArticleFlow, type Tab } from '@livedoc/document';
import {
  PAGES_LINK_CARD_INSET,
  landedPagesTab,
  planPagesRun,
  type PagesRunMade,
} from './pages-migration-plan';

// docs/specs/034-text-documents/migration.md "The run": what the run plans from a document's tabs, and each tab as it
// lands.

const flow = (title: string): ArticleFlow => ({
  blocks: [
    { id: 't', type: 'paragraph', style: 'title', runs: [{ text: title }] },
    { id: 'p', type: 'paragraph', runs: [{ text: 'Body' }] },
  ],
});

const box = { id: 'box', type: 'shape', shape: 'square', x: 10, y: 10, width: 50, height: 50 };

const pagesTab = (extra: Record<string, unknown> = {}) =>
  ({
    id: 'p',
    name: 'Brief',
    opensIn: 'pages',
    elements: [box],
    pages: [
      { id: 'i1', orientation: 'landscape', kind: 'infographic' },
      { id: 'a1', orientation: 'portrait', kind: 'article', flow: 'f' },
      { id: 'a2', orientation: 'portrait', kind: 'article', flow: 'f' },
    ],
    articles: { f: flow('Launch plan') },
    ...extra,
  }) as unknown as Tab;

const plain = { id: 'c', name: 'Canvas', elements: [box] } as unknown as Tab;

describe('planPagesRun', () => {
  it('answers none for a document without pages', () => {
    expect(planPagesRun([plain], 'Doc')).toEqual({ kind: 'none' });
  });

  it('plans each article, where its first page was, and counts the pages that go', () => {
    const plan = planPagesRun([plain, pagesTab()], 'Doc');
    if (plan.kind !== 'run') throw new Error(plan.kind);
    expect(plan.tabIds).toEqual(['p']);
    expect(plan.counts).toEqual({ tabs: 1, articles: 1, articlePages: 2, infographicPages: 1 });
    const [article] = plan.articles;
    expect(article).toMatchObject({ tabId: 'p', articleId: 'f', name: 'Launch plan' });
    expect(article!.accent).toMatch(/^#[0-9a-f]{6}$/i);
    const first = layOutPages(pagesOf(pagesTab()))[1]!.rect;
    expect(article!.at).toEqual({
      x: first.x + PAGES_LINK_CARD_INSET,
      y: first.y + PAGES_LINK_CARD_INSET,
    });
  });

  it('names an untitled article after its document', () => {
    const untitled = pagesTab({
      articles: { f: { blocks: [{ id: 'p', type: 'paragraph', runs: [{ text: 'x' }] }] } },
    });
    const plan = planPagesRun([untitled], 'Quarterly');
    expect(plan.kind === 'run' && plan.articles[0]!.name).toBe('Quarterly Article');
  });

  it('runs a tab that only opens in Pages, and an article with no page, at the origin', () => {
    const opens = { id: 'o', name: 'O', opensIn: 'pages', elements: [] } as unknown as Tab;
    const orphan = pagesTab({ pages: [] });
    const plan = planPagesRun([opens, orphan], 'Doc');
    if (plan.kind !== 'run') throw new Error(plan.kind);
    expect(plan.tabIds).toEqual(['o', 'p']);
    expect(plan.articles[0]!.at).toEqual({ x: 0, y: 0 });
  });

  it.each([
    ['kind', { pages: [{ id: 's', orientation: 'landscape', kind: 'slide' }] }],
    ['kind', { pages: [{ id: 'u', orientation: 'portrait' }] }],
    [
      'zones',
      {
        articles: {
          f: { blocks: [{ id: 'z', type: 'zone', zone: 'drawing', width: 10, height: 10 }] },
        },
      },
    ],
    [
      'notes',
      {
        articles: {
          f: { blocks: [{ id: 'n', type: 'paragraph', runs: [{ text: 'x', note: 'm' }] }] },
        },
      },
    ],
    [
      'notes',
      {
        elements: [
          { id: 'm', type: 'annotation', x: 0, y: 0, width: 1, height: 1, articleNote: 'f' },
        ],
      },
    ],
  ] as const)('refuses %s by name', (check, extra) => {
    expect(planPagesRun([pagesTab(extra)], 'Doc')).toEqual({ kind: 'refused', check, tabId: 'p' });
  });
});

describe('landedPagesTab', () => {
  const made = new Map<string, PagesRunMade>([
    ['f', { articleId: 'f', documentId: 'doc-text', name: 'Launch plan' }],
  ]);

  it('takes the pages and articles away, keeps every element, places a Link card and opens in Structured', () => {
    const tab = pagesTab();
    const plan = planPagesRun([tab], 'Doc');
    if (plan.kind !== 'run') throw new Error(plan.kind);
    const landed = landedPagesTab(tab, plan.articles, made, () => 'card');
    expect(landed).not.toHaveProperty('pages');
    expect(landed).not.toHaveProperty('articles');
    expect(landed).not.toHaveProperty('opensIn');
    expect(landed.elements).toEqual([
      box,
      {
        id: 'card',
        type: 'link-card',
        x: plan.articles[0]!.at.x,
        y: plan.articles[0]!.at.y,
        width: 280,
        height: 120,
        label: 'Launch plan',
        link: { kind: 'document', documentId: 'doc-text', name: 'Launch plan' },
      },
    ]);
    expect(landed.pagesRetired).toEqual({
      articles: [{ title: 'Launch plan', documentId: 'doc-text' }],
      otherPages: 1,
    });
  });

  it('keeps another mode a tab opens in', () => {
    const tab = pagesTab({ opensIn: 'draw' });
    const plan = planPagesRun([tab], 'Doc');
    if (plan.kind !== 'run') throw new Error(plan.kind);
    expect(
      (landedPagesTab(tab, plan.articles, made, () => 'c') as { opensIn?: unknown }).opensIn,
    ).toBe('draw');
  });
});
