import { describe, expect, it } from 'vitest';
import { DOCUMENT_DATE_MIN, DOCUMENT_DATE_SKEW_MS } from './document-dates';
import {
  NOTEBOOK_NOTES_MAX,
  NOTEBOOK_ORIGIN_MAX_PAGES,
  isNotebookId,
  readNotebookNotes,
  readNotebookOrigin,
  readStoredNotebookNotes,
  readStoredNotebookOrigin,
} from './notebook-origin';

// docs/specs/020-import-export/remarkable-import.md "Notebook origin": the api validates an origin whole.
const NOW = Date.UTC(2026, 11, 3);
const SYNCED = NOW - 1000;
const origin = (over: Record<string, unknown> = {}) => ({
  notebookId: 'nb-1',
  modifiedAt: Date.UTC(2026, 10, 29),
  pages: [
    { pageId: 'p-1', tabId: 't-1', rev: 0, fingerprint: '0123456789abcdef' },
    { pageId: 'p-2', tabId: 't-2', rev: 4, fingerprint: 'fedcba9876543210' },
  ],
  ...over,
});
const note = (over: Record<string, unknown> = {}) => ({
  notebookId: 'nb-1',
  modifiedAt: Date.UTC(2026, 10, 29),
  tabId: 't-1',
  layerId: 'layer_notes',
  fingerprint: '0123456789abcdef',
  ...over,
});

describe('readNotebookOrigin', () => {
  it('takes a whole origin, stamped with the api clock', () => {
    expect(readNotebookOrigin(origin({ syncedAt: 5 }), SYNCED, NOW)).toEqual({
      ok: true,
      origin: { ...origin(), syncedAt: SYNCED },
    });
  });

  it('takes null as a clear', () => {
    expect(readNotebookOrigin(null, SYNCED, NOW)).toEqual({ ok: true, origin: null });
  });

  it('takes a notebook of no pages', () => {
    expect(readNotebookOrigin(origin({ pages: [] }), SYNCED, NOW)).toEqual({
      ok: true,
      origin: { ...origin({ pages: [] }), syncedAt: SYNCED },
    });
  });

  it('keeps only the fields it knows', () => {
    const read = readNotebookOrigin(
      origin({ extra: 1, pages: [{ pageId: 'p', tabId: 't', rev: 1, more: 2 }] }),
      SYNCED,
      NOW,
    );
    expect(read).toEqual({
      ok: true,
      origin: {
        notebookId: 'nb-1',
        modifiedAt: Date.UTC(2026, 10, 29),
        syncedAt: SYNCED,
        pages: [{ pageId: 'p', tabId: 't', rev: 1, fingerprint: null }],
      },
    });
  });

  it('keeps a page\u2019s fingerprint, and reads one an older client left out as none', () => {
    const read = readNotebookOrigin(
      origin({
        pages: [
          { pageId: 'p', tabId: 't', rev: 1, fingerprint: '00ff00ff00ff00ff' },
          { pageId: 'q', tabId: 'u', rev: 1 },
          { pageId: 'r', tabId: 'v', rev: 1, fingerprint: null },
        ],
      }),
      SYNCED,
      NOW,
    );
    expect(read).toMatchObject({
      ok: true,
      origin: {
        pages: [
          { pageId: 'p', fingerprint: '00ff00ff00ff00ff' },
          { pageId: 'q', fingerprint: null },
          { pageId: 'r', fingerprint: null },
        ],
      },
    });
  });

  it.each([
    ['not an object', 'nb-1'],
    ['an array', []],
    ['no notebook id', origin({ notebookId: undefined })],
    ['an id with a slash', origin({ notebookId: 'a/b' })],
    ['an id past 64 characters', origin({ notebookId: 'a'.repeat(65) })],
    ['a modified date before 2000', origin({ modifiedAt: DOCUMENT_DATE_MIN - 1 })],
    ['a modified date past tomorrow', origin({ modifiedAt: NOW + DOCUMENT_DATE_SKEW_MS + 1 })],
    ['a fractional modified date', origin({ modifiedAt: Date.UTC(2026, 0, 1) + 0.5 })],
    ['pages not a list', origin({ pages: {} })],
    ['a page not an object', origin({ pages: [null] })],
    ['a page without a tab', origin({ pages: [{ pageId: 'p', rev: 0 }] })],
    ['a page with a bad id', origin({ pages: [{ pageId: 'p p', tabId: 't', rev: 0 }] })],
    ['a negative revision', origin({ pages: [{ pageId: 'p', tabId: 't', rev: -1 }] })],
    ['a fractional revision', origin({ pages: [{ pageId: 'p', tabId: 't', rev: 1.5 }] })],
    ['a revision as text', origin({ pages: [{ pageId: 'p', tabId: 't', rev: '1' }] })],
    [
      'a fingerprint not 16 hex characters',
      origin({ pages: [{ pageId: 'p', tabId: 't', rev: 1, fingerprint: 'ABC' }] }),
    ],
    [
      'a fingerprint as a number',
      origin({ pages: [{ pageId: 'p', tabId: 't', rev: 1, fingerprint: 12 }] }),
    ],
    [
      'a page twice',
      origin({
        pages: [
          { pageId: 'p', tabId: 't1', rev: 0 },
          { pageId: 'p', tabId: 't2', rev: 0 },
        ],
      }),
    ],
    [
      'a tab twice',
      origin({
        pages: [
          { pageId: 'p1', tabId: 't', rev: 0 },
          { pageId: 'p2', tabId: 't', rev: 0 },
        ],
      }),
    ],
  ])('refuses %s', (_why, value) => {
    expect(readNotebookOrigin(value, SYNCED, NOW)).toEqual({ ok: false });
  });

  it(`takes ${NOTEBOOK_ORIGIN_MAX_PAGES} pages and refuses one more`, () => {
    const pages = (n: number) =>
      Array.from({ length: n }, (_, i) => ({ pageId: `p${i}`, tabId: `t${i}`, rev: 0 }));
    expect(
      readNotebookOrigin(origin({ pages: pages(NOTEBOOK_ORIGIN_MAX_PAGES) }), SYNCED, NOW).ok,
    ).toBe(true);
    expect(
      readNotebookOrigin(origin({ pages: pages(NOTEBOOK_ORIGIN_MAX_PAGES + 1) }), SYNCED, NOW).ok,
    ).toBe(false);
  });
});

describe('readNotebookNotes', () => {
  it('takes a list of notes, null as a clear', () => {
    expect(readNotebookNotes([note({ extra: true })], NOW)).toEqual({ ok: true, notes: [note()] });
    expect(readNotebookNotes(null, NOW)).toEqual({ ok: true, notes: null });
  });

  it.each([
    ['not a list', note()],
    ['an entry not an object', ['x']],
    ['a bad notebook id', [note({ notebookId: '' })]],
    ['a bad tab id', [note({ tabId: 1 })]],
    ['a bad layer id', [note({ layerId: 'a b' })]],
    ['a bad date', [note({ modifiedAt: 0 })]],
    ['an uppercase fingerprint', [note({ fingerprint: '0123456789ABCDEF' })]],
    ['a short fingerprint', [note({ fingerprint: '0123' })]],
    ['one notebook twice', [note(), note({ tabId: 't-2' })]],
  ])('refuses %s', (_why, value) => {
    expect(readNotebookNotes(value, NOW)).toEqual({ ok: false });
  });

  it(`takes ${NOTEBOOK_NOTES_MAX} notebooks and refuses one more`, () => {
    const notes = (n: number) => Array.from({ length: n }, (_, i) => note({ notebookId: `n${i}` }));
    expect(readNotebookNotes(notes(NOTEBOOK_NOTES_MAX), NOW).ok).toBe(true);
    expect(readNotebookNotes(notes(NOTEBOOK_NOTES_MAX + 1), NOW).ok).toBe(false);
  });
});

describe('isNotebookId', () => {
  it('is a key id', () => {
    expect(isNotebookId('2b6e4c1a-0d1e')).toBe(true);
    expect(isNotebookId('a b')).toBe(false);
  });
});

describe('reading what is stored', () => {
  it('reads a stored origin and notes back', () => {
    const stored = { ...origin(), syncedAt: SYNCED };
    expect(readStoredNotebookOrigin(JSON.stringify(stored))).toEqual(stored);
    expect(readStoredNotebookNotes(JSON.stringify([note()]))).toEqual([note()]);
  });

  it('reads nothing stored as null', () => {
    expect(readStoredNotebookOrigin(null)).toBeNull();
    expect(readStoredNotebookNotes(null)).toBeNull();
  });

  it('reads an unreadable value as null', () => {
    expect(readStoredNotebookOrigin('{')).toBeNull();
    expect(readStoredNotebookOrigin(JSON.stringify(origin({ notebookId: '' })))).toBeNull();
    expect(readStoredNotebookOrigin(JSON.stringify(origin()))).toBeNull();
    expect(readStoredNotebookNotes('[')).toBeNull();
    expect(readStoredNotebookNotes('{}')).toBeNull();
  });
});
