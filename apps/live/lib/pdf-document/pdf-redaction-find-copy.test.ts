// docs/specs/035-pdf-documents/redaction-and-protection.md "Finding text to redact": its progress, its count, more than
// it lists said, and its results under their pages.
import { describe, expect, it } from 'vitest';
import type { RedactionFound } from './pdf-redaction-find';
import { redactFindGroups, redactFindStatus } from './pdf-redaction-find-copy';

const found = (page: number, at: number) => ({ id: `${page}:${at}`, page }) as RedactionFound;

describe('redactFindStatus', () => {
  it('says the progress, then how many it found', () => {
    expect(redactFindStatus(null, 12)).toBe('');
    expect(redactFindStatus({ results: [], searched: 2, more: false }, 12)).toBe(
      'Searching page 3 of 12…',
    );
    expect(redactFindStatus({ results: [], searched: 12, more: false }, 12)).toBe('No results');
    expect(redactFindStatus({ results: [found(0, 1)], searched: 12, more: false }, 12)).toBe(
      '1 result',
    );
    expect(
      redactFindStatus({ results: [found(0, 1), found(0, 2)], searched: 12, more: false }, 12),
    ).toBe('2 results');
    expect(redactFindStatus({ results: [], searched: 4, more: true }, 12)).toBe(
      'More than 5,000 found. Narrow the search to see the rest.',
    );
  });
});

describe('redactFindGroups', () => {
  it('groups the results by page, under its label where it has one', () => {
    const groups = redactFindGroups(
      [found(0, 1), found(0, 9), found(2, 3)],
      [{ label: null }, { label: null }, { label: 'iv' }],
    );
    expect(groups.map((group) => [group.heading, group.results.length])).toEqual([
      ['Page 1', 2],
      ['Page iv', 1],
    ]);
  });
});
