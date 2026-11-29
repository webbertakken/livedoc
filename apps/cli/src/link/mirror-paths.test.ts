import { describe, expect, it } from 'vitest';
import {
  folderChain,
  folderHoldOf,
  folderPathSegments,
  legacyFolderPath,
  mirrorPathFor,
  outlinePathOf,
} from './mirror-paths';

// Paths (docs/specs/027-repositories/repository-link.md, RL7, CLI27, CLI85).

const folders = new Map(
  [
    { id: 'root-folder', name: 'Minigames', parentId: null },
    { id: 'screens-01', name: 'Screens & Menus', parentId: 'root-folder' },
    { id: 'deep-0001', name: '***', parentId: 'screens-01' },
    { id: 'elsewhere', name: 'Elsewhere', parentId: null },
  ].map((f) => [f.id, f]),
);

describe('folderPathSegments', () => {
  it('names the folders below the covered folder down to the document’s, as they are named', () => {
    expect(folderPathSegments('deep-0001', 'root-folder', folders)).toEqual([
      'Screens & Menus',
      '***',
    ]);
    expect(folderPathSegments('screens-01', 'root-folder', folders)).toEqual(['Screens & Menus']);
  });

  it('slugs them as directories were once named (RL7 before folder names)', () => {
    expect(legacyFolderPath(folderChain('deep-0001', 'root-folder', folders))).toEqual([
      'screens-menus',
      'deep-000',
    ]);
  });

  it('is empty in the covered folder itself, outside it, or without one', () => {
    expect(folderPathSegments('root-folder', 'root-folder', folders)).toEqual([]);
    expect(folderPathSegments('elsewhere', 'root-folder', folders)).toEqual([]);
    expect(folderPathSegments(null, 'root-folder', folders)).toEqual([]);
    expect(folderPathSegments('screens-01', null, folders)).toEqual([]);
    expect(folderPathSegments('gone', 'root-folder', folders)).toEqual([]);
  });
});

// native-files.md "Names and paths": a folder is a directory of its name, held back when it cannot be one.
describe('folderHoldOf', () => {
  const tree = new Map(
    [
      { id: 'root', name: 'Docs', parentId: null },
      { id: 'ok', name: 'Plans', parentId: 'root' },
      { id: 'bad', name: 'Q3: plans', parentId: 'ok' },
      { id: 'a', name: 'Notes', parentId: 'root' },
      { id: 'b', name: 'notes', parentId: 'root' },
      { id: 'c', name: 'NOTES', parentId: 'elsewhere' },
      { id: 'a2', name: 'Notes', parentId: 'root' },
    ].map((f) => [f.id, f]),
  );
  const hold = (id: string) => folderHoldOf(folderChain(id, 'root', tree), tree.values());

  it('holds none for portable folders that collide with no sibling', () => {
    expect(hold('ok')).toBeNull();
    expect(hold('root')).toBeNull();
  });

  it('names the first folder on the path that cannot be a directory, and its fix', () => {
    expect(hold('bad')).toEqual({ folder: 'Plans/Q3: plans', fix: 'remove :' });
  });

  it('lets the first sibling by name keep a colliding directory, the others held naming it', () => {
    expect(hold('a')).toBeNull();
    expect(hold('b')).toEqual({ folder: 'notes', fix: 'Notes holds that directory; rename one' });
    // The same name twice: the first by id keeps it.
    expect(hold('a2')).toEqual({ folder: 'Notes', fix: 'Notes holds that directory; rename one' });
  });
});
describe('mirrorPathFor', () => {
  const doc = { id: 'abcdef12-3456', name: 'Home screen' };

  it('names the file by its slug under its folder path', () => {
    expect(mirrorPathFor(doc, ['screens'], new Set())).toBe('screens/home-screen.livedoc.json');
    expect(mirrorPathFor(doc, [], new Set())).toBe('home-screen.livedoc.json');
  });

  it('steps aside for a path another document holds: its short id, then its whole id', () => {
    const taken = new Set(['home-screen.livedoc.json']);
    expect(mirrorPathFor(doc, [], taken)).toBe('home-screen-abcdef12.livedoc.json');
    taken.add('home-screen-abcdef12.livedoc.json');
    expect(mirrorPathFor(doc, [], taken)).toBe('home-screen-abcdef12-3456.livedoc.json');
    taken.add('home-screen-abcdef12-3456.livedoc.json');
    expect(mirrorPathFor(doc, [], taken)).toBe('home-screen-abcdef12-3456.livedoc.json');
  });

  it('keeps a whole id that names another folder inside its own', () => {
    const hostile = { id: '../../etc/x', name: 'Home screen' };
    const taken = new Set([
      'screens/home-screen.livedoc.json',
      mirrorPathFor(hostile, ['screens'], new Set(['screens/home-screen.livedoc.json'])),
    ]);
    const path = mirrorPathFor(hostile, ['screens'], taken);
    expect(path.startsWith('screens/')).toBe(true);
    expect(path).not.toContain('..');
    expect(path.split('/')).toHaveLength(2);
  });

  it('keeps an id inside its folder when the name leaves no slug', () => {
    const hostile = { id: '../../etc/x', name: '!!!' };
    for (const taken of [new Set<string>(), new Set(['screens/------et.livedoc.json'])]) {
      const path = mirrorPathFor(hostile, ['screens'], taken);
      expect(path).not.toContain('..');
      expect(path.split('/')).toHaveLength(2);
    }
  });
});

describe('outlinePathOf', () => {
  it('sits beside the mirror file as <slug>.md', () => {
    expect(outlinePathOf('screens/home-screen.livedoc.json')).toBe('screens/home-screen.md');
  });
});
