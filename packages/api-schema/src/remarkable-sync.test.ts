import { describe, expect, it } from 'vitest';
import {
  remarkableSyncSource,
  remarkableSyncSources,
  type SyncableFolder,
} from './remarkable-sync';

// R38: a folder is synced when it, or any folder above it, has the setting on; the nearest such folder is its source.

const folder = (id: string, parentId: string | null, remarkableSync = false): SyncableFolder => ({
  id,
  parentId,
  remarkableSync,
});

const tree = [
  folder('games', null, true),
  folder('td', 'games'),
  folder('levels', 'td', true),
  folder('art', 'levels'),
  folder('notes', null),
  folder('drafts', 'notes'),
];

describe('remarkableSyncSource', () => {
  it('is the folder itself when its own setting is on', () => {
    expect(remarkableSyncSource(tree, 'games')).toBe('games');
  });

  it('is the nearest folder above that has the setting on', () => {
    expect(remarkableSyncSource(tree, 'td')).toBe('games');
    expect(remarkableSyncSource(tree, 'art')).toBe('levels');
  });

  it('is null for a folder with no synced folder above it', () => {
    expect(remarkableSyncSource(tree, 'notes')).toBeNull();
    expect(remarkableSyncSource(tree, 'drafts')).toBeNull();
  });

  it('is null for a folder that is not in the list', () => {
    expect(remarkableSyncSource(tree, 'gone')).toBeNull();
  });

  it('is null, not a hang, for a parent chain that loops', () => {
    const loop = [folder('a', 'b'), folder('b', 'a')];
    expect(remarkableSyncSource(loop, 'a')).toBeNull();
  });

  it('is null for a parent that is not in the list', () => {
    expect(remarkableSyncSource([folder('orphan', 'missing')], 'orphan')).toBeNull();
  });
});

describe('remarkableSyncSources', () => {
  it('answers every folder at once, the same as one at a time', () => {
    const all = remarkableSyncSources(tree);
    expect([...all]).toEqual([
      ['games', 'games'],
      ['td', 'games'],
      ['levels', 'levels'],
      ['art', 'levels'],
      ['notes', null],
      ['drafts', null],
    ]);
  });

  it('keeps going when a folder in a loop is reached from outside it', () => {
    const loop = [folder('a', 'b'), folder('b', 'a'), folder('c', 'a')];
    expect(Object.fromEntries(remarkableSyncSources(loop))).toEqual({ a: null, b: null, c: null });
  });
});
