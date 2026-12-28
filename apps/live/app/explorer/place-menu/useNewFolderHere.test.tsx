// @vitest-environment jsdom

// Where a new folder is offered, and in which place (docs/specs/013-workspace/folders.md "The place's own menu").

import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { VIEW_TITLES } from '../view-titles';
import { useNewFolderHere } from './useNewFolderHere';

const page = vi.hoisted(() => ({
  explorer: {} as Record<string, unknown>,
  design: 'split',
  address: '',
}));
vi.mock('../ExplorerContext', () => ({ useExplorer: () => page.explorer }));
vi.mock('../designs/explorer-design', () => ({ useExplorerDesign: () => page.design }));
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(page.address) }));

const createFolder = vi.fn();
const createTeamFolder = vi.fn();

const at = (
  selected: { kind: string; id?: string },
  { design = 'split', address = '', filtered = false } = {},
) => {
  page.design = design;
  page.address = address;
  page.explorer = {
    selected,
    lensResult: { active: filtered },
    folderById: new Map([['f1', { id: 'f1', name: 'Orders' }]]),
    teams: [{ id: 't1', name: 'Design team' }],
    teamFolders: [{ id: 'tf1', name: 'Sprints', teamId: 't1', parentId: null }],
    createFolder,
    createTeamFolder,
  };
  return renderHook(() => useNewFolderHere()).result.current;
};

beforeEach(() => vi.clearAllMocks());

describe('useNewFolderHere', () => {
  it('makes a folder at the root of Documents', () => {
    const here = at({ kind: 'all' })!;
    expect(here).toMatchObject({ label: 'New Folder', place: { name: VIEW_TITLES.all } });
    here.create();
    expect(createFolder).toHaveBeenCalledWith(null);
  });

  it('makes a subfolder in the folder shown', () => {
    const here = at({ kind: 'folder', id: 'f1' })!;
    expect(here).toMatchObject({ label: 'New Subfolder', place: { name: 'Orders' } });
    here.create();
    expect(createFolder).toHaveBeenCalledWith('f1');
  });

  it('makes a team’s folder at its root or in its open folder', () => {
    const root = at({ kind: 'team', id: 't1' })!;
    expect(root).toMatchObject({ label: 'New Folder', place: { name: 'Design team' } });
    root.create();
    const inside = at({ kind: 'team', id: 't1' }, { address: 'id=t1&folder=tf1' })!;
    expect(inside).toMatchObject({ label: 'New Subfolder', place: { name: 'Sprints' } });
    inside.create();
    expect(createTeamFolder.mock.calls).toEqual([
      ['t1', null],
      ['t1', 'tf1'],
    ]);
  });

  it('leaves a team’s own page, whose library offers its own, alone', () => {
    expect(at({ kind: 'team', id: 't1' }, { design: 'classic' })).toBeNull();
    expect(at({ kind: 'team', id: 't1' }, { address: 'id=t1&page=team' })).toBeNull();
  });

  // What is shared with a person has no place for their folders, whatever their role on each document.
  it.each(['home', 'recent', 'shared', 'favourites', 'search', 'offline', 'tags', 'trash'])(
    'offers none in %s, a view the app gathers',
    (kind) => expect(at({ kind })).toBeNull(),
  );

  it('offers none in a list the filters narrow, where it would not show', () => {
    expect(at({ kind: 'all' }, { filtered: true })).toBeNull();
    expect(at({ kind: 'folder', id: 'f1' }, { filtered: true })).toBeNull();
    expect(at({ kind: 'team', id: 't1' }, { filtered: true })).toBeNull();
  });

  it('offers none in a folder or team that is not there', () => {
    expect(at({ kind: 'folder', id: 'gone' })).toBeNull();
    expect(at({ kind: 'team', id: 'gone' })).toBeNull();
    expect(at({ kind: 'team', id: 't1' }, { address: 'id=t1&folder=gone' })).toBeNull();
  });
});
