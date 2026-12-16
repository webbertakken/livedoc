import { describe, expect, it } from 'vitest';
import type { Folder } from '@livedoc/api-schema';
import { VerbRefusal } from './define';
import type { Libraries } from './find-documents';
import { folderChoices, matchFolders, resolveFolderRef } from './folders';

// The person's folders as paths (CLI86): personal first, then each team by name, depth first.

const folder = (
  id: string,
  name: string,
  parentId: string | null = null,
  remarkableSync = false,
): Folder => ({
  id,
  name,
  parentId,
  teamId: null,
  ownerId: 'u',
  createdAt: 1,
  updatedAt: 1,
  remarkableSync,
});

const libraries: Libraries = {
  personal: {
    documents: [],
    folders: [
      folder('f-screens', 'Screens', 'f-games'),
      folder('f-games', 'Minigames'),
      folder('f-art', 'Art'),
    ],
  },
  teams: [
    { id: 't2', name: 'Zed', documents: [], folders: [folder('f-z', 'Zone')] },
    { id: 't1', name: 'Platform', documents: [], folders: [folder('f-arch', 'Architecture')] },
  ],
};
const choices = folderChoices(libraries);

describe('folderChoices', () => {
  it('lists personal folders depth first by name, then each team’s, teams by name', () => {
    expect(choices.map(({ id, path, library, teamId }) => ({ id, path, library, teamId }))).toEqual(
      [
        { id: 'f-art', path: 'Art', library: 'personal', teamId: null },
        { id: 'f-games', path: 'Minigames', library: 'personal', teamId: null },
        { id: 'f-screens', path: 'Minigames/Screens', library: 'personal', teamId: null },
        { id: 'f-arch', path: 'Architecture', library: 'Platform', teamId: 't1' },
        { id: 'f-z', path: 'Zone', library: 'Zed', teamId: 't2' },
      ],
    );
  });

  // CLI89: each folder carries its own name, its parent and when it was made, for a mirror that pairs by them.
  it("carries each folder's name, parent and created date", () => {
    expect(choices[2]).toMatchObject({ name: 'Screens', parentId: 'f-games', createdAt: 1 });
  });

  // R38: a folder is synced through its own setting, or the nearest folder above that has one; a team's never is.
  it('reads which folder’s setting covers each folder, and none for a team’s', () => {
    const synced = folderChoices({
      personal: {
        documents: [],
        folders: [
          folder('f-games', 'Minigames', null, true),
          folder('f-screens', 'Screens', 'f-games'),
          folder('f-art', 'Art'),
        ],
      },
      teams: [
        {
          id: 't1',
          name: 'Platform',
          documents: [],
          folders: [{ ...folder('f-arch', 'Arch'), remarkableSync: true }],
        },
      ],
    });
    expect(synced.map((c) => [c.id, c.remarkableSync, c.remarkableSyncVia])).toEqual([
      ['f-art', false, null],
      ['f-games', true, 'f-games'],
      ['f-screens', false, 'f-games'],
      ['f-arch', false, null],
    ]);
  });

  it('reads every folder as off from an api that sends no setting', () => {
    const old = { ...folder('f-old', 'Old') } as Partial<Folder>;
    delete old.remarkableSync;
    const [only] = folderChoices({
      personal: { documents: [], folders: [old as Folder] },
      teams: [],
    });
    expect(only).toMatchObject({ remarkableSync: false, remarkableSyncVia: null });
  });

  it('keeps siblings of one name both, in the order the library gave them', () => {
    const twins: Libraries = {
      personal: {
        documents: [],
        folders: [
          folder('c', 'Alpha'),
          folder('z', 'Zeta'),
          folder('b', 'Same'),
          folder('a', 'Same'),
        ],
      },
      teams: [],
    };
    expect(folderChoices(twins).map((c) => c.id)).toEqual(['c', 'b', 'a', 'z']);
  });
});

describe('matchFolders and resolveFolderRef', () => {
  it('names a folder by its id, an id prefix or its own name ignoring case', () => {
    expect(matchFolders(choices, 'f-arch').map((c) => c.id)).toEqual(['f-arch']);
    expect(matchFolders(choices, 'f-sc').map((c) => c.id)).toEqual(['f-screens']);
    expect(matchFolders(choices, 'screens').map((c) => c.id)).toEqual(['f-screens']);
    expect(resolveFolderRef(choices, 'minigames', '--folder').id).toBe('f-games');
  });

  it('refuses none with the nearest, and several with them all, as not found', () => {
    const refusal = (ref: string) => {
      try {
        resolveFolderRef(choices, ref, '--folder');
      } catch (err) {
        if (err instanceof VerbRefusal) return err;
      }
      throw new Error('expected a refusal');
    };

    expect(refusal('mini')).toMatchObject({
      status: 404,
      code: 'not_found',
      message: 'no folder matches "mini"; the nearest:',
    });
    expect(refusal('mini').lines).toHaveLength(2);
    expect(refusal('f-ar').code).toBe('ambiguous');
    expect(refusal('f-ar').hint).toMatch(/^--folder f-ar/);
  });
});
