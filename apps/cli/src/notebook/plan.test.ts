import { describe, expect, it } from 'vitest';
import type { RmLandedPage } from '@livedoc/remarkable';
import { planNotebookReplace } from './plan';

// docs/specs/020-import-export/remarkable-import.md "Importing again".

const tab = (name: string) => ({ name, opensIn: 'draw' as const, elements: [] });
const ok = (pageId: string, number: number): RmLandedPage => ({
  pageId,
  number,
  ok: true,
  tab: tab(`Page ${number}`),
  report: { landed: {}, degraded: [], skipped: [] },
});
const refused = (pageId: string, number: number): RmLandedPage => ({
  pageId,
  number,
  ok: false,
  rejection: 'page-too-old',
  message: 'Old.',
});
const origin = {
  notebookId: 'nb',
  modifiedAt: 100,
  syncedAt: 1,
  pages: [
    { pageId: 'p1', tabId: 't1', rev: 2, fingerprint: 'f1' },
    { pageId: 'p2', tabId: 't2', rev: 3, fingerprint: 'f2' },
  ],
};
const current = [
  { id: 't1', name: 'Page 1', rev: 2, fingerprint: 'f1' },
  { id: 't2', name: 'Page 2', rev: 3, fingerprint: 'f2' },
];
let n = 0;
const plan = (o: Partial<Parameters<typeof planNotebookReplace>[0]>) =>
  planNotebookReplace({
    pages: [ok('p1', 1), ok('p2', 2)],
    modifiedAt: 200,
    origin,
    current,
    replaceEdited: false,
    newId: () => `new-${++n}`,
    ...o,
  });

describe('planNotebookReplace', () => {
  it('writes nothing when the notebook is unchanged', () => {
    expect(plan({ modifiedAt: 100 })).toEqual({ kind: 'unchanged' });
  });

  it('replaces each page\u2019s tab from the revision the last import left', () => {
    expect(plan({})).toEqual({
      kind: 'replace',
      steps: [
        {
          kind: 'replace',
          pageId: 'p1',
          tabId: 't1',
          name: 'Page 1',
          baseRev: 2,
          rename: null,
          tab: tab('Page 1'),
        },
        {
          kind: 'replace',
          pageId: 'p2',
          tabId: 't2',
          name: 'Page 2',
          baseRev: 3,
          rename: null,
          tab: tab('Page 2'),
        },
      ],
    });
  });

  it('names the tabs edited since, a removed one too', () => {
    expect(plan({ current: [{ id: 't1', name: 'Plan', rev: 5, fingerprint: 'other' }] })).toEqual({
      kind: 'edited',
      tabs: [
        { tabId: 't1', name: 'Plan' },
        { tabId: 't2', name: 't2 (removed)' },
      ],
    });
  });

  it('replaces them anyway with --replace-edited, making a tab for one removed', () => {
    const made = plan({
      current: [{ id: 't1', name: 'Plan', rev: 5, fingerprint: 'other' }],
      replaceEdited: true,
    });
    expect(made).toMatchObject({
      kind: 'replace',
      steps: [
        { kind: 'replace', tabId: 't1', name: 'Plan', baseRev: null, rename: null },
        { kind: 'create', pageId: 'p2', name: 'Page 2' },
      ],
    });
  });

  it('adds a tab for a new page, renumbers a default name, removes a page gone', () => {
    const made = plan({ pages: [ok('p0', 1), ok('p2', 2)] });
    expect(made).toMatchObject({
      kind: 'replace',
      steps: [
        { kind: 'create', pageId: 'p0', name: 'Page 1' },
        { kind: 'replace', tabId: 't2', name: 'Page 2', rename: null },
        { kind: 'remove', pageId: 'p1', tabId: 't1', name: 'Page 1' },
      ],
    });
    const moved = plan({ pages: [ok('p2', 1)] });
    expect(moved).toMatchObject({
      steps: [
        { kind: 'replace', tabId: 't2', name: 'Page 1', rename: 'Page 1' },
        { kind: 'remove' },
      ],
    });
  });

  it('keeps a renamed tab\u2019s own name', () => {
    const named = plan({
      pages: [ok('p2', 1)],
      current: [current[0]!, { id: 't2', name: 'Ideas', rev: 3, fingerprint: 'f2' }],
    });
    expect(named).toMatchObject({
      steps: [{ kind: 'replace', name: 'Ideas', rename: null }, { kind: 'remove' }],
    });
  });

  it('leaves the tab of a page it could not read this time', () => {
    expect(plan({ pages: [ok('p1', 1), refused('p2', 2), refused('p3', 3)] })).toMatchObject({
      steps: [
        { kind: 'replace', tabId: 't1' },
        { kind: 'keep', tabId: 't2', rev: 3 },
      ],
    });
  });

  // The rule behind it: a save that changes no element is not an edit (remarkable-import.md "Importing again").
  describe('a tab whose revision moved', () => {
    const moved = (fingerprint: string) => [
      { id: 't1', name: 'Page 1', rev: 6, fingerprint },
      current[1]!,
    ];

    it('is not edited when its elements are the ones the import left', () => {
      expect(plan({ current: moved('f1') })).toMatchObject({
        kind: 'replace',
        steps: [
          { kind: 'replace', tabId: 't1', baseRev: 6 },
          { kind: 'replace', tabId: 't2' },
        ],
      });
    });

    it('is edited when any element differs from the ones the import left', () => {
      expect(plan({ current: moved('changed') })).toEqual({
        kind: 'edited',
        tabs: [{ tabId: 't1', name: 'Page 1' }],
      });
    });

    it('is judged by its revision alone when the origin holds no fingerprint', () => {
      const legacy = {
        ...origin,
        pages: [
          { pageId: 'p1', tabId: 't1', rev: 2, fingerprint: null },
          { pageId: 'p2', tabId: 't2', rev: 3, fingerprint: null },
        ],
      };
      expect(plan({ origin: legacy, current: moved('f1') })).toMatchObject({ kind: 'edited' });
      expect(plan({ origin: legacy })).toMatchObject({ kind: 'replace' });
    });

    it('is replaced whatever its elements with --replace-edited, on no base', () => {
      expect(plan({ current: moved('changed'), replaceEdited: true })).toMatchObject({
        steps: [{ kind: 'replace', tabId: 't1', baseRev: null }, { kind: 'replace' }],
      });
    });
  });
});
