import { describe, expect, it } from 'vitest';
import type { Folder } from '@livedoc/api-schema';
import { parseLinkFile } from '../link-file';
import { planAdoption, type AdoptCandidate, type AdoptionInput } from './adopt-plan';
import { pathKey } from './native-paths';
import { TEXT_DOCUMENT_ADAPTER } from './text-document-adapter';

// docs/specs/027-repositories/native-files.md "Adopting files"; the blueprint's Phase 2 table: each `local-new` file
// to one action, in path order, the counted ones last.

const link = parseLinkFile(
  '[covers]\nfolder = "top"\n[mirror]\nlevel = "files"\ndir = "docs"\n',
  '/repo/livedoc.toml',
);
const folder = (id: string, name: string, parentId: string | null): Folder => ({
  id,
  name,
  parentId,
  teamId: 'team-1',
  ownerId: 'o',
  createdAt: 0,
  updatedAt: 0,
  remarkableSync: false,
});
const folders = [
  folder('top', 'Top', null),
  folder('specs', 'Specs', 'top'),
  folder('old', 'Old', 'specs'),
  folder('elsewhere', 'Specs', null),
];
const text = (path: string, hash = `sha256:${path}`): AdoptCandidate => ({
  path,
  ignored: null,
  adapter: TEXT_DOCUMENT_ADAPTER,
  hash,
});

const plan = (candidates: AdoptCandidate[], overrides: Partial<AdoptionInput> = {}) =>
  planAdoption({
    link,
    candidates,
    coveredFolderId: 'top',
    tree: { teamId: 'team-1', folders },
    claimed: new Map(),
    present: new Map(candidates.map((c) => [pathKey(c.path), c.path])),
    ...overrides,
  });

const notAdopted = (path: string | null, why: string, detail: string | null = null, count = 1) => ({
  kind: 'not-adopted',
  documentId: null,
  path,
  why,
  detail,
  count,
});

describe('planAdoption', () => {
  it('adopts a file into the folder its directories name, under the covered folder', () => {
    expect(plan([text('Specs/Old/Plan.fodt'), text('Notes.docx')])).toEqual([
      {
        kind: 'adopt',
        documentId: null,
        path: 'Notes.docx',
        to: 'Notes.docx',
        name: 'Notes',
        adapter: 'text-document',
        placement: { teamId: 'team-1', folderId: 'top' },
        create: [],
        hash: 'sha256:Notes.docx',
      },
      expect.objectContaining({
        path: 'Specs/Old/Plan.fodt',
        to: 'Specs/Old/Plan.fodt',
        name: 'Plan',
        placement: { teamId: 'team-1', folderId: 'old' },
        create: [],
      }),
    ]);
  });

  it('names the folders to make below the deepest that exists', () => {
    expect(plan([text('Specs/New/Deeper/Plan.fodt')])).toEqual([
      expect.objectContaining({
        placement: { teamId: 'team-1', folderId: 'specs' },
        create: ['New', 'Deeper'],
      }),
    ]);
  });

  it('writes a package in the link’s form: a .odt under the flat form becomes its .fodt', () => {
    expect(plan([text('a.odt')])).toEqual([
      expect.objectContaining({ path: 'a.odt', to: 'a.fodt', name: 'a' }),
    ]);
  });

  it('reports a symbolic link, a file over the limit and an LFS pointer, one line each', () => {
    const ignored = (path: string, why: 'link' | 'size' | 'lfs'): AdoptCandidate => ({
      path,
      ignored: why,
      adapter: null,
      hash: null,
    });
    expect(
      plan([ignored('a.odt', 'link'), ignored('b.docx', 'size'), ignored('c.bin', 'lfs')]),
    ).toEqual([
      notAdopted('a.odt', 'link'),
      notAdopted('b.docx', 'size'),
      notAdopted('c.bin', 'lfs'),
    ]);
  });

  it('counts the files no adapter adopts in one line, last', () => {
    const none = (path: string): AdoptCandidate => ({
      path,
      ignored: null,
      adapter: null,
      hash: null,
    });
    expect(plan([none('README.md'), text('b.fodt'), none('c.png')])).toEqual([
      expect.objectContaining({ kind: 'adopt', path: 'b.fodt' }),
      notAdopted(null, 'pending', null, 2),
    ]);
  });

  it('counts every file in one line when the link covers no folder it can read', () => {
    const none: AdoptCandidate = { path: 'x.md', ignored: null, adapter: null, hash: null };
    for (const overrides of [{ coveredFolderId: null }, { tree: null }])
      expect(plan([text('a.fodt'), none], overrides)).toEqual([
        notAdopted(null, 'uncovered', null, 2),
      ]);
  });

  it('adopts nothing below a directory that can’t be a folder, saying so once', () => {
    expect(plan([text('Bad:dir/a.fodt'), text('Bad:dir/b.fodt'), text('specs/c.fodt')])).toEqual([
      notAdopted('Bad:dir', 'folder', 'remove :'),
      notAdopted(
        'specs',
        'folder',
        'the folder “Specs” differs only in letter case or form; rename one',
      ),
    ]);
    expect(plan([text('Specs/New/Bad./a.fodt')])).toEqual([
      notAdopted('Specs/New/Bad.', 'folder', 'remove the trailing dot'),
    ]);
  });

  it('adopts nothing below a folder that is itself held back', () => {
    const twins = [...folders, folder('specs-2', 'specs', 'top')];
    expect(plan([text('specs/a.fodt')], { tree: { teamId: 'team-1', folders: twins } })).toEqual([
      notAdopted('specs', 'folder', 'Specs holds that directory; rename one'),
    ]);
  });

  it('reports a name that can’t be a document name', () => {
    expect(plan([text('CON.fodt')])).toEqual([
      notAdopted('CON.fodt', 'name', 'a name Windows reserves: rename it'),
    ]);
  });

  it('reports a file whose document would collide with one there already, or with an earlier one', () => {
    const claimed = new Map([[pathKey('Specs/plan.fodt'), 'Specs/plan.fodt']]);
    expect(plan([text('Specs/Plan.fodt')], { claimed })).toEqual([
      notAdopted('Specs/Plan.fodt', 'collides', 'Specs/plan.fodt'),
    ]);
    expect(plan([text('a.fodt'), text('a.odt')])).toEqual([
      expect.objectContaining({ kind: 'adopt', path: 'a.fodt' }),
      notAdopted('a.odt', 'collides', 'a.fodt'),
    ]);
  });

  it('never moves a file onto one it did not write', () => {
    const none: AdoptCandidate = { path: 'a.fodt', ignored: null, adapter: null, hash: null };
    expect(plan([none, text('a.odt')])).toEqual([
      notAdopted('a.odt', 'collides', 'a.fodt'),
      notAdopted(null, 'pending', null, 1),
    ]);
  });
});
