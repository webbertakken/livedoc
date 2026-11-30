import { describe, expect, it } from 'vitest';
import {
  articlesOf,
  MAX_ARTICLE_BLOCK_TEXT,
  normaliseRuns,
  parseArticleBlock,
  parseArticleFlow,
  parseArticleStyle,
} from './article-flow';
import type { ArticleBlock } from './article-flow';

const P = (id: string, text = id): ArticleBlock => ({
  id,
  type: 'paragraph',
  runs: text ? [{ text }] : [],
});

describe('article writing: reading it', () => {
  it('keeps valid runs, merges same-format neighbours, drops the rest', () => {
    expect(
      normaliseRuns([
        { text: 'a', b: true },
        { text: 'b', b: true },
        { text: '' },
        { text: 'c', href: 'javascript:alert(1)', color: 'red' },
        { text: 'd', href: 'https://x.dev', hl: '#ff0', sup: true, sub: true },
        'nope',
      ]),
    ).toEqual([
      { text: 'ab', b: true },
      { text: 'c' },
      { text: 'd', href: 'https://x.dev', hl: '#ff0', sup: true },
    ]);
  });

  it('caps the text of a block', () => {
    const runs = normaliseRuns([{ text: 'x'.repeat(MAX_ARTICLE_BLOCK_TEXT + 50) }]);
    expect(runs[0]!.text).toHaveLength(MAX_ARTICLE_BLOCK_TEXT);
  });

  it('caps the text of a block without cutting an emoji in half', () => {
    const runs = normaliseRuns([{ text: `x${'😀'.repeat(MAX_ARTICLE_BLOCK_TEXT)}` }]);
    const text = runs[0]!.text;
    expect(text).toHaveLength(MAX_ARTICLE_BLOCK_TEXT - 1);
    expect(text.endsWith('😀')).toBe(true);
  });

  it('reads each block type and drops defaults', () => {
    expect(
      parseArticleBlock({ id: 'a', type: 'paragraph', style: 'body', align: 'left', runs: [] }),
    ).toEqual({ id: 'a', type: 'paragraph', runs: [] });
    expect(
      parseArticleBlock({ id: 'a', type: 'list', list: 'todo', level: 9, checked: true, runs: [] }),
    ).toEqual({
      id: 'a',
      type: 'list',
      list: 'todo',
      level: 4,
      checked: true,
      runs: [],
    });
    expect(
      parseArticleBlock({ id: 'a', type: 'list', list: 'bullet', checked: true, runs: [] }),
    ).toEqual({
      id: 'a',
      type: 'list',
      list: 'bullet',
      runs: [],
    });
    expect(
      parseArticleBlock({
        id: 'a',
        type: 'zone',
        zone: 'drawing',
        width: 5,
        height: 99999,
        at: { x: 1, y: 'no' },
      }),
    ).toEqual({
      id: 'a',
      type: 'zone',
      zone: 'drawing',
      width: 24,
      height: 2000,
    });
    expect(
      parseArticleBlock({ id: 'a', type: 'zone', zone: 'other', width: 50, height: 50 }),
    ).toBeUndefined();
    expect(parseArticleBlock({ id: '', type: 'divider' })).toBeUndefined();
    expect(parseArticleBlock({ id: 'a', type: 'video' })).toBeUndefined();
  });

  it('reads a flow: repeats and junk dropped, never empty', () => {
    const flow = parseArticleFlow({
      blocks: [P('a'), P('a'), { id: 'z' }, { id: 'c', type: 'divider' }],
    });
    expect(flow.blocks.map((b) => b.id)).toEqual(['a', 'c']);
    expect(parseArticleFlow({ blocks: [] }, 'x').blocks).toEqual([
      { id: 'x', type: 'paragraph', runs: [] },
    ]);
    expect(parseArticleFlow(null).blocks).toHaveLength(1);
  });

  it('reads a style field by field', () => {
    expect(
      parseArticleStyle({
        look: 'notebook',
        accent: '#123456',
        margins: 'tiny',
        rules: 'headings',
        bodyFont: 'Lora!',
      }),
    ).toEqual({ look: 'notebook', accent: '#123456', rules: 'headings' });
    expect(parseArticleStyle({ nothing: 1 })).toBeUndefined();
  });

  it('reads the tab articles once per stored object', () => {
    const articles = { d1: { blocks: [P('a')] }, '': { blocks: [] } };
    const a = articlesOf({ articles });
    expect(Object.keys(a)).toEqual(['d1']);
    expect(articlesOf({ articles })).toBe(a);
    expect(articlesOf({})).toEqual({});
  });
});
