import { describe, expect, it } from 'vitest';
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
});
