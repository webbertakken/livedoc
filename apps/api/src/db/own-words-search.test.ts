import { describe, expect, it } from 'vitest';
import { tell } from '../kept-bytes/kept-units';
import { sqliteD1 } from '../test-sqlite-d1';
import { contentSearchStatements, searchContent } from './content-search';
import { matchOwnTabsSql, rankTabs, type MatchingTab } from './own-words-search';

// docs/specs/013-workspace/content-search.md "Two ways to the same answer".
const NOW = 1_000_000;

async function library(tabs: number) {
  const { env, sql } = sqliteD1();
  const queries: string[] = [];
  const prepare = env.DB.prepare.bind(env.DB);
  for (const [owner, count] of [
    ['me', tabs],
    ['other', 5],
  ] as const) {
    for (let i = 0; i < count; i++) {
      sql.exec(`INSERT INTO documents (id, owner_id, name, saved_at, created_at)
        VALUES ('${owner}-${i}', '${owner}', 'n', ${NOW + i}, 1)`);
      await tell(env, contentSearchStatements(env, `${owner}-${i}`, 't', 'T', 'customer order'));
    }
  }
  env.DB.prepare = (query: string) => {
    queries.push(query);
    return prepare(query);
  };
  return { env, queries };
}

describe('a search', () => {
  it('never opens the index everybody shares for a reader of few tabs', async () => {
    const { env, queries } = await library(3);

    const found = await searchContent(env, 'me', 'customer', NOW, 3);

    expect(found.map((m) => m.documentId)).toEqual(['me-2', 'me-1', 'me-0']);
    expect(queries.join('\n')).not.toContain('content_search_fts');
    expect(matchOwnTabsSql(0.5)).not.toContain('content_search_fts');
  });

  it('asks the index for a reader of more tabs than it reads one by one', async () => {
    const { env, queries } = await library(4);

    const found = await searchContent(env, 'me', 'customer', NOW, 3);

    expect(found).toHaveLength(4);
    expect(queries.join('\n')).toContain('content_search_fts');
  });
});

describe('rankTabs', () => {
  const tab = (id: number, times: number[], over: Partial<MatchingTab> = {}): MatchingTab => ({
    id,
    document_id: `d${id}`,
    tab_id: 't',
    tab_name: 'T',
    size: 100,
    saved_at: id,
    times,
    ...over,
  });
  const order = (tabs: MatchingTab[], most = 50) => rankTabs(tabs, most).map((t) => t.id);

  it('puts the tab that holds the words more often first', () => {
    expect(order([tab(3, [1, 1]), tab(1, [4, 4])])).toEqual([1, 3]);
  });

  it('puts the shorter of two tabs first', () => {
    expect(order([tab(3, [1], { size: 9_000 }), tab(1, [1])])).toEqual([1, 3]);
  });

  it('weighs a trigram that few tabs hold above a common one', () => {
    expect(order([tab(1, [1, 0]), tab(2, [1, 0]), tab(3, [1, 0]), tab(4, [0, 1])])[0]).toBe(4);
  });

  it('puts the newest first where nothing else tells two apart', () => {
    expect(order([tab(1, [1]), tab(2, [1])])).toEqual([2, 1]);
  });

  it('answers the best tab of each document, and no more than asked', () => {
    const twice = tab(1, [5], { document_id: 'd2' });
    expect(order([tab(2, [1]), twice, tab(3, [1])])).toEqual([1, 3]);
    expect(order([tab(1, [1]), tab(2, [1]), tab(3, [1])], 2)).toEqual([3, 2]);
  });
});
