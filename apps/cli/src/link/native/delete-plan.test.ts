import { describe, expect, it } from 'vitest';
import type { Folder, OverviewView } from '@livedoc/api-schema';
import type { RemoteFact } from '../remote';
import type { SyncRecord } from '../sync-record';
import { planDeletes, type DeleteInput } from './delete-plan';
import type { MissingFile } from './move-plan';
import type { NativeDoc } from './native-plan';
import { pathKey } from './native-paths';
import { TEXT_DOCUMENT_ADAPTER } from './text-document-adapter';

// docs/specs/027-repositories/native-files.md "Deletes"; the blueprint's Phase 4b table: each document whose recorded
// file is missing (no move explaining it) to the Trash, written again, or held by the gate; folders emptied go too;
// a directory gone whole halts the pass.

const folder = (id: string, name: string, parentId: string | null): Folder => ({
  id,
  name,
  parentId,
  teamId: null,
  ownerId: 'o',
  createdAt: 0,
  updatedAt: 0,
  remarkableSync: false,
});
const folders = [
  folder('top', 'Top', null),
  folder('specs', 'Specs', 'top'),
  folder('old', 'Old', 'specs'),
  folder('notes', 'Notes', 'top'),
];

const fact = (rev: number): RemoteFact => ({
  kind: 'readable',
  overview: { tabs: [{ outOfScope: false, tab: { id: 'w' }, rev }] } as unknown as OverviewView,
  envelope: null,
});
const missing = (id: string, folderPath: string[] = [], rev = 3): MissingFile => {
  const doc: NativeDoc = {
    documentId: id,
    name: id,
    folderPath,
    adapter: TEXT_DOCUMENT_ADAPTER,
    tabId: 'w',
    hold: null,
    fact: fact(rev),
    covered: true,
    record: undefined,
    extension: '.fodt',
  };
  const path = [...folderPath, `${id}.fodt`].join('/');
  const record: SyncRecord = { path, document: id, tab: 'w', rev: 3, hash: 'sha256:x' };
  return { doc, record, rev };
};

const plan = (over: Partial<DeleteInput>) =>
  planDeletes({
    missing: [missing('plan')],
    gate: { acts: true },
    anyLeft: true,
    covered: [],
    coveredFolderId: 'top',
    tree: { teamId: null, folders },
    present: new Map(),
    ...over,
  });

const trash = (id: string, path = `${id}.fodt`) => ({
  kind: 'native-trash',
  documentId: id,
  name: id,
  path,
});

describe('planDeletes', () => {
  it('moves a document whose file was deleted here to the Trash', () => {
    expect(plan({})).toEqual({ actions: [trash('plan')], halted: false });
  });

  it('writes the file again when LiveDoc changed the document since: an edit outranks a delete', () => {
    expect(plan({ missing: [missing('plan', [], 5)] }).actions).toEqual([
      {
        kind: 'native-write',
        documentId: 'plan',
        name: 'plan',
        tabId: 'w',
        extension: '.fodt',
        adapter: 'text-document',
        reason: 'restored',
        path: 'plan.fodt',
        from: null,
        rev: { from: 3, to: 5 },
      },
    ]);
  });

  it('refuses to write it again over a file livedoc did not write', () => {
    const present = new Map([[pathKey('plan.fodt'), 'Plan.fodt']]);
    expect(plan({ missing: [missing('plan', [], 5)], present }).actions).toEqual([
      {
        kind: 'refuse',
        documentId: 'plan',
        path: 'plan.fodt',
        reason: 'occupied',
        detail: 'Plan.fodt',
        native: true,
      },
    ]);
  });

  it('holds the delete where it does not act, naming why', () => {
    const gate = { acts: false, why: 'branch', branch: 'feature', main: 'main' } as const;
    expect(plan({ gate }).actions).toEqual([
      { kind: 'report', reason: 'deleted', documentId: 'plan', path: 'plan.fodt', gate },
    ]);
  });

  it('halts when no file the link wrote is left', () => {
    expect(plan({ anyLeft: false })).toEqual({
      actions: [{ kind: 'report', reason: 'halted', documentId: null, path: null }],
      halted: true,
    });
    expect(plan({ anyLeft: false, missing: [] })).toEqual({ actions: [], halted: false });
  });

  it('removes each folder its documents all left, deepest first, once nothing is left in it', () => {
    const { actions } = plan({
      missing: [missing('a', ['Specs', 'Old']), missing('b', ['Specs'])],
      covered: [
        { id: 'a', folderPath: ['Specs', 'Old'] },
        { id: 'b', folderPath: ['Specs'] },
        { id: 'c', folderPath: ['Notes'] },
      ],
    });
    expect(actions).toEqual([
      trash('a', 'Specs/Old/a.fodt'),
      trash('b', 'Specs/b.fodt'),
      {
        kind: 'folder-remove',
        documentId: null,
        folderId: 'old',
        name: 'Old',
        path: 'Specs/Old',
        documents: ['a'],
      },
      {
        kind: 'folder-remove',
        documentId: null,
        folderId: 'specs',
        name: 'Specs',
        path: 'Specs',
        documents: ['a', 'b'],
      },
    ]);
  });

  it('judges sibling folders of the same depth in name order, each on its own', () => {
    const paths = plan({
      missing: [missing('b', ['Specs']), missing('a', ['Notes'])],
    }).actions.flatMap((a) => (a.kind === 'folder-remove' ? [a.path] : []));
    // Specs keeps its folder Old.
    expect(paths).toEqual(['Notes']);
  });

  it('keeps a folder with a document, a folder or a file left in it', () => {
    const removed = (over: Partial<DeleteInput>) =>
      plan({ missing: [missing('a', ['Specs', 'Old'])], ...over }).actions.flatMap((a) =>
        a.kind === 'folder-remove' ? [a.path] : [],
      );
    // A document left in Specs keeps it; Old goes.
    expect(
      removed({
        covered: [
          { id: 'a', folderPath: ['Specs', 'Old'] },
          { id: 'b', folderPath: ['Specs'] },
        ],
      }),
    ).toEqual(['Specs/Old']);
    // A file left in Old's directory keeps both.
    expect(
      removed({ present: new Map([[pathKey('Specs/Old/x.txt'), 'Specs/Old/x.txt']]) }),
    ).toEqual([]);
    // A folder left below Specs keeps it.
    expect(
      removed({ tree: { teamId: null, folders: [...folders, folder('new', 'New', 'specs')] } }),
    ).toEqual(['Specs/Old']);
    // A folder the tree does not hold is left alone; so is every folder without a covered folder.
    expect(removed({ missing: [missing('a', ['Gone'])] })).toEqual([]);
    expect(removed({ tree: null })).toEqual([]);
  });
});
