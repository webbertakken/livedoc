import { describe, expect, it } from 'vitest';
import {
  PAGES_RETIRED_PAGES_MESSAGE,
  PAGES_RETIRED_SEEN_KEY,
  notePagesRetiredSeen,
  pagesRetiredNoticeOf,
  pagesRetiredSeen,
} from './pages-retired-notice';

// docs/specs/034-text-documents/migration.md "What a person sees".

const store = () => {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (k: string) => items.get(k) ?? null,
    setItem: (k: string, v: string) => void items.set(k, v),
  };
};

describe('pagesRetiredNoticeOf', () => {
  it('names the first article that became a text document', () => {
    expect(
      pagesRetiredNoticeOf([
        {},
        { pagesRetired: { articles: [{ title: 'Launch plan', documentId: 'd1' }], otherPages: 1 } },
      ]),
    ).toEqual({
      kind: 'article',
      message: "Your article 'Launch plan' is now a text document",
      documentId: 'd1',
    });
  });

  it('says the pages retired where only other pages went', () => {
    expect(pagesRetiredNoticeOf([{ pagesRetired: { articles: [], otherPages: 2 } }])).toEqual({
      kind: 'pages',
      message: PAGES_RETIRED_PAGES_MESSAGE,
    });
  });

  it('says nothing for a document the migration left alone, or only reopened in Structured', () => {
    expect(pagesRetiredNoticeOf([{}])).toBeNull();
    expect(pagesRetiredNoticeOf([{ pagesRetired: { articles: [], otherPages: 0 } }])).toBeNull();
  });
});

describe('the browser’s record', () => {
  it('shows a document’s notice once', () => {
    const s = store();
    expect(pagesRetiredSeen(s, 'a')).toBe(false);
    notePagesRetiredSeen(s, 'a');
    notePagesRetiredSeen(s, 'a');
    expect(pagesRetiredSeen(s, 'a')).toBe(true);
    expect(pagesRetiredSeen(s, 'b')).toBe(false);
    expect(JSON.parse(s.items.get(PAGES_RETIRED_SEEN_KEY)!)).toEqual(['a']);
  });

  it('reads a damaged record as none', () => {
    const s = store();
    s.setItem(PAGES_RETIRED_SEEN_KEY, '{not json');
    expect(pagesRetiredSeen(s, 'a')).toBe(false);
    s.setItem(PAGES_RETIRED_SEEN_KEY, '{"a":1}');
    expect(pagesRetiredSeen(s, 'a')).toBe(false);
  });
});
