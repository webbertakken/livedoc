import { describe, expect, it } from 'vitest';
import type { PaneDocument } from '../../views';
import { mostUsedOf, picturesAcross } from './most-used';

// docs/specs/013-workspace/explorer-designs.md "Columns": Home's line of most used documents.
const doc = (id: string) => ({ id }) as PaneDocument;
const used = (documentId: string, useDays: number, lastUsedAt = 0) => ({
  documentId,
  useDays,
  lastUsedAt,
});

describe('mostUsedOf', () => {
  it('puts the most days first, equal ones the latest used first', () => {
    const items = [used('a', 2, 9), used('b', 5), used('c', 2, 10)];
    expect(mostUsedOf([doc('a'), doc('b'), doc('c')], items, 9).map((d) => d.id)).toEqual([
      'b',
      'c',
      'a',
    ]);
  });

  it('keeps to the list under it, never one that was not used, and no more than fit', () => {
    const items = [used('gone', 9), used('a', 3), used('never', 0), used('b', 2), used('c', 1)];
    const listed = ['a', 'b', 'c', 'never'].map(doc);
    expect(mostUsedOf(listed, items, 2).map((d) => d.id)).toEqual(['a', 'b']);
    expect(mostUsedOf(listed, items, 9).map((d) => d.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('picturesAcross', () => {
  it('holds as many as fit, one at least and never more than there can be', () => {
    expect([80, 760, 1184, 2400].map(picturesAcross)).toEqual([1, 6, 9, 16]);
  });
});
