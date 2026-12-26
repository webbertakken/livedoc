import { describe, expect, it } from 'vitest';
import type { SharedTabReach } from '@livedoc/api-schema';
import { reachException, reachLines, REACH_LINES_MAX } from './shared-tabs-reach';

// docs/specs/006-document/tab-document-many-to-many.md "Who else can open a tab".

const place = (over: Partial<SharedTabReach> = {}): SharedTabReach => ({
  tabId: 't',
  tabName: 'Planning',
  documentId: 'b',
  documentName: 'Roadmap',
  teamName: null,
  link: false,
  ...over,
});

describe('reachLines', () => {
  it('says which tab, in which document, and who can open that one', () => {
    expect(
      reachLines([
        place({ teamName: 'Design' }),
        place({ link: true }),
        place({ teamName: 'Design', link: true }),
      ]),
    ).toEqual([
      '"Planning" is also in "Roadmap", which every member of Design can open.',
      '"Planning" is also in "Roadmap", which anyone with a link to it can open.',
      '"Planning" is also in "Roadmap", which every member of Design and anyone with a link to it can open.',
    ]);
  });

  it('counts the places past the first few', () => {
    const places = (n: number) =>
      Array.from({ length: n }, (_, i) => place({ documentName: `D${i}`, link: true }));
    expect(reachLines(places(REACH_LINES_MAX))).toHaveLength(REACH_LINES_MAX);
    expect(reachLines(places(REACH_LINES_MAX + 1)).at(-1)).toBe('And 1 more like this.');
    expect(reachLines(places(REACH_LINES_MAX + 2)).at(-1)).toBe('And 2 more like these.');
  });

  it('says nothing for a document whose tabs are nowhere else', () => {
    expect(reachLines([])).toEqual([]);
    expect(reachException([])).toBe('');
  });
});

describe('reachException', () => {
  it('counts tabs, not places', () => {
    expect(reachException([place(), place({ documentId: 'c' })])).toBe(
      ', except for the tab below',
    );
    expect(reachException([place(), place({ tabId: 'u' })])).toBe(', except for the tabs below');
  });
});
