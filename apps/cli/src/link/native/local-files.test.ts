import { describe, expect, it } from 'vitest';
import { fakeIo } from '../../testing/fake-io';
import { parseLinkFile } from '../link-file';
import { isGeneratedPath, walkLocalFiles } from './local-files';

// docs/specs/027-repositories/native-files.md "Adopting files": every file under `dir`, walked as the scan walks it,
// symbolic links never followed; generated files are never documents.

const linkOf = (dir: string) =>
  parseLinkFile(
    `[covers]\nfolder = "f"\n[mirror]\nlevel = "files"\ndir = "${dir}"\n`,
    '/repo/livedoc.toml',
  );

describe('walkLocalFiles', () => {
  it('lists every file and symbolic link under dir, sorted, never entering dot directories, node_modules or a nested link', async () => {
    const io = fakeIo({
      files: {
        '/repo/livedoc.toml': '',
        '/repo/docs/b.fodt': 'x',
        '/repo/docs/a/z.docx': 'x',
        '/repo/docs/.hidden.fodt': 'x',
        '/repo/docs/.git/x.fodt': 'x',
        '/repo/docs/node_modules/m.fodt': 'x',
        '/repo/docs/nested/livedoc.toml': '',
        '/repo/docs/nested/n.fodt': 'x',
        '/repo/outside.fodt': 'x',
      },
      links: { '/repo/docs/linked.odt': '/elsewhere/x.odt' },
    });
    expect(await walkLocalFiles(io, linkOf('docs'))).toEqual([
      { path: 'a/z.docx', kind: 'file' },
      { path: 'b.fodt', kind: 'file' },
      { path: 'linked.odt', kind: 'link' },
    ]);
  });

  it('orders by path, a file before a directory of the same stem', async () => {
    const io = fakeIo({ files: { '/repo/docs/a/x.fodt': 'x', '/repo/docs/a.fodt': 'x' } });
    expect((await walkLocalFiles(io, linkOf('docs'))).map((f) => f.path)).toEqual([
      'a.fodt',
      'a/x.fodt',
    ]);
  });

  it('walks the link root itself when dir is `.`, and nothing when dir is missing', async () => {
    const io = fakeIo({ files: { '/repo/livedoc.toml': '', '/repo/p.fodt': 'x' } });
    expect(await walkLocalFiles(io, linkOf('.'))).toEqual([
      { path: 'livedoc.toml', kind: 'file' },
      { path: 'p.fodt', kind: 'file' },
    ]);
    expect(await walkLocalFiles(io, linkOf('missing'))).toEqual([]);
  });
});

describe('isGeneratedPath', () => {
  it('knows mirror files, outlines, renders, INDEX.md at the root and the link file', () => {
    const outlines = new Set(['games/plan.md']);
    for (const path of [
      'plan.livedoc.json',
      'a/plan.livedoc.md',
      'a/plan.livedoc.svg',
      'games/plan.md',
      'INDEX.md',
      'livedoc.toml',
    ])
      expect(isGeneratedPath(path, outlines)).toBe(true);
    for (const path of ['plan.md', 'a/INDEX.md', 'plan.fodt', 'a/livedoc.json'])
      expect(isGeneratedPath(path, outlines)).toBe(false);
  });
});
