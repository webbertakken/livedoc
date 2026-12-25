// Content search over the reader's own words (docs/specs/013-workspace/content-search.md "Two ways to the same
// answer"): the tabs they may open are read and matched one by one, so what a search takes follows their library and
// never what everybody else has written. Ranked as the shared index ranks, by bm25, over those tabs alone.
import { VISIBLE_DOCUMENTS_CTES } from './document-visibility';
import type { Env } from '../types';

export type SearchRow = { document_id: string; tab_id: string; tab_name: string; snip: string };

/** What a search asks, as compiled: `words` holds the trigrams of each long word. */
export type SearchTerms = {
  short: readonly string[];
  words: readonly (readonly string[])[];
  trigrams: readonly string[];
};

/** A matching tab: its size in characters, and how often it holds each of the query's trigrams, in their order. */
export type MatchingTab = {
  id: number;
  document_id: string;
  tab_id: string;
  tab_name: string;
  size: number;
  saved_at: number;
  times: readonly number[];
};

const TABS_IN_REACH = `visible v CROSS JOIN content_search s ON s.document_id = v.id
   WHERE (v.scope_tab_id IS NULL OR v.scope_tab_id = s.tab_id)`;

// ?3 = the most tabs read this way: one more is counted, never all of a large library.
const COUNT_SQL = `WITH ${VISIBLE_DOCUMENTS_CTES}
SELECT count(*) AS tabs FROM (SELECT 1 FROM ${TABS_IN_REACH} LIMIT ?3 + 1)`;

/** Exported for the guard in own-words-search.test.ts: it names no shared index. */
export const matchOwnTabsSql = (minShare: number) => `WITH ${VISIBLE_DOCUMENTS_CTES}
SELECT s.rowid AS id, s.document_id, s.tab_id, s.tab_name, v.saved_at, length(s.folded) AS size,
       (SELECT json_group_array((length(s.folded) - length(replace(s.folded, t.value, ''))) / 3)
          FROM json_each(?6) t) AS times
  FROM ${TABS_IN_REACH}
   AND (SELECT count(*) FROM (SELECT 1 FROM ${TABS_IN_REACH} LIMIT ?3 + 1)) <= ?3
   AND NOT EXISTS (SELECT 1 FROM json_each(?4) w WHERE instr(' ' || s.folded, ' ' || w.value) = 0)
   AND NOT EXISTS (
     SELECT 1 FROM json_each(?5) w
      WHERE (SELECT count(*) FROM json_each(w.value) t WHERE instr(s.folded, t.value) > 0)
            < ${minShare} * json_array_length(w.value))`;

const TEXTS_SQL = `SELECT rowid AS id, text FROM content_search
 WHERE rowid IN (SELECT value FROM json_each(?1))`;

// bm25's own constants, as SQLite's index uses them.
const K1 = 1.2;
const B = 0.75;

/** The best tab of each document, best first: by bm25, then by how many trigrams it holds, then newest saved. */
export function rankTabs(tabs: readonly MatchingTab[], most: number): MatchingTab[] {
  const meanSize = tabs.reduce((sum, tab) => sum + tab.size, 0) / tabs.length;
  const holding = (at: number) => tabs.filter((tab) => (tab.times[at] ?? 0) > 0).length;
  const weights = (tabs[0]?.times ?? []).map((_, at) => {
    const n = holding(at);
    return Math.log(1 + (tabs.length - n + 0.5) / (n + 0.5));
  });
  const ranked = tabs
    .map((tab) => ({
      tab,
      matched: tab.times.filter((n) => n > 0).length,
      fit: tab.times.reduce((sum, n, at) => {
        const damped = n + K1 * (1 - B + (B * tab.size) / meanSize);
        return sum + ((weights[at] ?? 0) * n * (K1 + 1)) / damped;
      }, 0),
    }))
    .sort((a, b) => b.fit - a.fit || b.matched - a.matched || b.tab.saved_at - a.tab.saved_at);
  const seen = new Set<string>();
  return ranked
    .map(({ tab }) => tab)
    .filter(({ document_id }) => !seen.has(document_id) && seen.add(document_id))
    .slice(0, most);
}

/** The matches among the reader's own tabs, best first, or null where they may open more than `tabsMax` of them. */
export async function searchOwnWords(
  env: Pick<Env, 'DB'>,
  owner: string,
  terms: SearchTerms,
  now: number,
  limits: { tabsMax: number; minShare: number; resultsMax: number },
): Promise<SearchRow[] | null> {
  const [counted, matching] = await env.DB.batch<Record<string, unknown>>([
    env.DB.prepare(COUNT_SQL).bind(owner, now, limits.tabsMax),
    env.DB.prepare(matchOwnTabsSql(limits.minShare)).bind(
      owner,
      now,
      limits.tabsMax,
      JSON.stringify(terms.short),
      JSON.stringify(terms.words),
      JSON.stringify(terms.trigrams),
    ),
  ]);
  if (Number(counted?.results[0]?.tabs ?? 0) > limits.tabsMax) return null;
  const tabs = (matching?.results ?? []).map((row): MatchingTab => ({
    ...(row as Omit<MatchingTab, 'times'>),
    times: JSON.parse(String(row.times)) as number[],
  }));
  if (tabs.length === 0) return [];
  const best = rankTabs(tabs, limits.resultsMax);
  const { results } = await env.DB.prepare(TEXTS_SQL)
    .bind(JSON.stringify(best.map(({ id }) => id)))
    .all<{ id: number; text: string }>();
  const texts = new Map(results.map(({ id, text }) => [id, text]));
  // A tab whose text went between the two reads is no match any more.
  return best.flatMap(({ id, document_id, tab_id, tab_name }) => {
    const snip = texts.get(id);
    return snip === undefined ? [] : [{ document_id, tab_id, tab_name, snip }];
  });
}
