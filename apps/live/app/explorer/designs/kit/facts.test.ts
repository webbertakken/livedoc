import { describe, expect, it } from 'vitest';
import type { PaneDocument } from '../../views';
import { changedLine, contentsLine, generatedBy } from './facts';

const NOW = new Date(2026, 11, 24, 15, 30).getTime();
const others = {
  people: [],
  sentence: 'Priya commented',
  quote: null,
  at: NOW - 60_000,
  isNew: true,
};

describe('facts', () => {
  // explorer-designs.md "Whose work it is": what an agent does for a person is theirs, so it is never named.
  it('name who changed it only when it was someone else', () => {
    expect(changedLine({ savedAt: NOW - 86_400_000 }, undefined, NOW)).toBe('Changed yesterday');
    expect(changedLine({ savedAt: others.at }, others, NOW)).toBe('Priya commented, 15:29');
    expect(changedLine({ savedAt: NOW }, others, NOW)).toBe('Changed 15:30');
  });

  it('name the tool that made it', () => {
    expect(generatedBy({ source: 'cli' })).toBe('the command line');
    expect(generatedBy({ source: null })).toBeNull();
  });

  it('count what is in it, and guess nothing', () => {
    const stats = { mode: 'diagram' as const, elements: 1200, comments: 1, bytes: 1 };
    expect(contentsLine({ stats, empty: false })).toBe('1,200 elements, 1 comment');
    expect(contentsLine({ stats: { ...stats, comments: 0, elements: 1 }, empty: false })).toBe(
      '1 element',
    );
    expect(contentsLine({ stats: null, empty: false })).toBeNull();
    expect(contentsLine({ stats: null, empty: true })).toBe('Nothing drawn yet');
  });

  it('name what a text document and a spreadsheet count, never elements', () => {
    const stats = { mode: 'diagram' as const, elements: 1200, comments: 0, bytes: 1 };
    expect(contentsLine({ stats, empty: false, textDocument: true })).toBe('1,200 characters');
    expect(
      contentsLine({ stats: { ...stats, elements: 1 }, empty: false, spreadsheet: true }),
    ).toBe('1 cell');
  });

  it('say nothing of a PDF whose pages are not read', () => {
    const pdf = { pages: 0, unreadable: true } as NonNullable<PaneDocument['pdf']>;
    expect(contentsLine({ stats: null, empty: false, pdf })).toBeNull();
  });

  it('count a PDF’s pages, and say so of one whose pages a password keeps', () => {
    const pdf = { bytes: 1_000, pages: 3 } as NonNullable<PaneDocument['pdf']>;
    expect(contentsLine({ stats: null, empty: false, pdf })).toBe('3 pages');
    expect(
      contentsLine({ stats: null, empty: false, pdf: { ...pdf, pages: 0, protected: true } }),
    ).toBe('Protected by a password');
  });
});
