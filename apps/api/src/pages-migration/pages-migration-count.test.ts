import { describe, expect, it } from 'vitest';
import { countPagesMigration, NO_PAGES_COUNTS, type PagesTab } from './pages-migration-count';

// docs/specs/034-text-documents/migration.md "Running it": what the migration would do to a document, as counts.

const article = (blocks: unknown[]) => ({ blocks });

describe('countPagesMigration', () => {
  it('counts nothing for a document with no pages', () => {
    expect(
      countPagesMigration([{ elements: [] }, { elements: [{ id: 'a', type: 'square' }] }]),
    ).toEqual({
      kind: 'none',
      counts: NO_PAGES_COUNTS,
    });
    expect(countPagesMigration([])).toEqual({ kind: 'none', counts: NO_PAGES_COUNTS });
  });

  it('counts pages by kind, an unchosen page apart, and the tabs holding them', () => {
    const tabs: PagesTab[] = [
      {
        elements: [],
        opensIn: 'pages',
        pages: [
          { id: 'p1' },
          { id: 'p2', kind: 'infographic' },
          { id: 'p3', kind: 'slide' },
          { id: 'p4', kind: 'slide' },
        ],
      },
      {
        elements: [],
        pages: [
          { id: 'p5', kind: 'logo' },
          { id: 'p6', kind: 'wireframe' },
        ],
      },
      { elements: [], opensIn: 'diagram' },
    ];
    const plan = countPagesMigration(tabs);
    expect(plan.kind).toBe('pages');
    expect(plan.counts).toMatchObject({
      tabsWithPages: 2,
      tabsOpeningInPages: 1,
      pagesUnchosen: 1,
      pagesInfographic: 1,
      pagesSlide: 2,
      pagesLogo: 1,
      pagesWireframe: 1,
      pagesArticle: 0,
      articles: 0,
    });
  });

  it('counts articles, their blocks and zones, margin notes, and one text document an article', () => {
    const plan = countPagesMigration([
      {
        opensIn: 'pages',
        pages: [
          { id: 'a1', kind: 'article', flow: 'f1' },
          { id: 'a2', kind: 'article', flow: 'f1' },
          { id: 'b1', kind: 'article', flow: 'f2' },
        ],
        articles: {
          f1: article([
            { id: '1', type: 'paragraph' },
            { id: '2', type: 'zone', zone: 'object' },
            { id: '3', type: 'zone', zone: 'drawing' },
          ]),
          f2: article([{ id: '4', type: 'list' }]),
        },
        elements: [
          { id: 'n1', type: 'annotation', articleNote: 'comment' },
          { id: 'n2', type: 'annotation' },
          { id: 'z', type: 'square' },
        ],
      },
    ]);
    expect(plan.counts).toMatchObject({
      pagesArticle: 3,
      articles: 2,
      articleBlocks: 4,
      objectZones: 1,
      drawingZones: 1,
      noteThreads: 1,
      textDocuments: 2,
    });
  });

  it('reads an article with no pages, and a tab opening in Pages with none, as pages to retire', () => {
    expect(countPagesMigration([{ elements: [], articles: { f: article([]) } }]).kind).toBe(
      'pages',
    );
    expect(countPagesMigration([{ elements: [], opensIn: 'pages' }]).kind).toBe('pages');
  });

  it('counts malformed stored data as none of what it should hold', () => {
    const plan = countPagesMigration([
      { elements: 'x', pages: 'not a list', articles: [1, 2] },
      {
        elements: [null, 3],
        pages: [null, 7, { id: 'p' }],
        articles: { f: { blocks: 'x' }, g: null },
      },
    ]);
    expect(plan.counts).toMatchObject({
      tabsWithPages: 1,
      pagesUnchosen: 1,
      articles: 2,
      articleBlocks: 0,
      noteThreads: 0,
    });
  });
});
