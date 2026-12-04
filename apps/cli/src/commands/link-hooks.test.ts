import { describe, expect, it } from 'vitest';
import { run } from '../main';
import { EXIT } from '../output/exit-codes';
import { fakeIo, type FakeIo } from '../testing/fake-io';
import { HOOK_LINE, RECORDS_ATTRIBUTE } from './link-hooks';

// `link hooks install|uninstall` (docs/specs/027-repositories/repository-link.md "The hooks", `link hooks install`,
// in detail): the guarded lines in `.husky/` or git's hooks directory, the merge driver in the clone's config, the
// records' attribute beside each link file; uninstall removes exactly those.

const LINK = '[covers]\nfolder = "games"\n[mirror]\nlevel = "files"\ndir = "docs"\n';

function setup(files: Record<string, string> = {}, inGit = true) {
  const config = new Map<string, string>();
  const io = fakeIo({
    files: { '/work/livedoc.toml': LINK, ...files },
    tool: (_command, args) => {
      const ask = args.slice(2);
      if (!inGit) return { code: 128, stdout: '' };
      if (ask.join(' ') === 'rev-parse --show-toplevel') return { code: 0, stdout: '/work\n' };
      if (ask[0] === 'rev-parse') return { code: 0, stdout: '/work/.git/hooks\n' };
      if (ask[0] === 'config') {
        const rest = ask.slice(2);
        if (rest[0] === '--unset') return { code: config.delete(rest[1]!) ? 0 : 5, stdout: '' };
        if (rest.length === 2) {
          config.set(rest[0]!, rest[1]!);
          return { code: 0, stdout: '' };
        }
        const value = config.get(rest[0]!);
        return value === undefined ? { code: 1, stdout: '' } : { code: 0, stdout: `${value}\n` };
      }
      return { code: 1, stdout: '' };
    },
  });
  return { io, config };
}

async function hooks(io: FakeIo, action: string) {
  const before = io.out().length;
  const code = await run(['link', 'hooks', action], io);
  return { code, out: io.out().slice(before).split('\n').filter(Boolean) };
}

const file = (io: FakeIo, path: string) => io.fileMap.get(path)?.data;

describe('link hooks', () => {
  it('installs the guarded lines in git’s hooks directory, the driver and the records’ attribute, once', async () => {
    const { io, config } = setup({ '/work/.git/hooks/pre-commit': '#!/bin/sh\nnpm test' });
    const first = await hooks(io, 'install');
    expect(first).toEqual({
      code: EXIT.done,
      out: [
        '+ .git/hooks/pre-commit: livedoc sync --hook',
        '+ .git/hooks/pre-merge-commit: livedoc sync --hook',
        '+ .git/config: merge driver livedoc',
        `+ .gitattributes: ${RECORDS_ATTRIBUTE}`,
      ],
    });
    expect(file(io, '/work/.git/hooks/pre-commit')).toBe(`#!/bin/sh\nnpm test\n${HOOK_LINE}\n`);
    expect(file(io, '/work/.git/hooks/pre-merge-commit')).toBe(`#!/bin/sh\n${HOOK_LINE}\n`);
    expect(io.fileMap.get('/work/.git/hooks/pre-merge-commit')?.mode).toBe(0o755);
    expect(Object.fromEntries(config)).toEqual({
      'merge.livedoc.name': 'livedoc sync records',
      'merge.livedoc.driver': 'livedoc link merge-driver %O %A %B %P',
    });
    expect(file(io, '/work/.gitattributes')).toBe(`${RECORDS_ATTRIBUTE}\n`);
    const again = await hooks(io, 'install');
    expect(again.out.every((l) => l.startsWith('= '))).toBe(true);
    expect(file(io, '/work/.git/hooks/pre-commit')).toBe(`#!/bin/sh\nnpm test\n${HOOK_LINE}\n`);
  });

  it('writes to .husky/ when the work tree has one, and names lefthook’s line for a person to add', async () => {
    const { io } = setup({
      '/work/.husky/pre-commit': 'pnpm lint-staged\n',
      '/work/lefthook.yml': 'pre-commit:\n',
    });
    const { out } = await hooks(io, 'install');
    expect(out.slice(0, 2)).toEqual([
      '+ .husky/pre-commit: livedoc sync --hook',
      '+ .husky/pre-merge-commit: livedoc sync --hook',
    ]);
    expect(out).toContain(`? lefthook.yml: add under pre-commit commands: run: ${HOOK_LINE}`);
    expect(file(io, '/work/.husky/pre-commit')).toBe(`pnpm lint-staged\n${HOOK_LINE}\n`);
  });

  it('uninstalls exactly what it installed, and says when there is nothing', async () => {
    const { io, config } = setup({
      '/work/.git/hooks/pre-commit': '#!/bin/sh\nnpm test\n',
      '/work/.gitattributes': '*.png binary\n',
    });
    await hooks(io, 'install');
    expect((await hooks(io, 'uninstall')).out).toEqual([
      '- .git/hooks/pre-commit: livedoc sync --hook',
      '- .git/hooks/pre-merge-commit: livedoc sync --hook',
      '- .git/config: merge driver livedoc',
      `- .gitattributes: ${RECORDS_ATTRIBUTE}`,
    ]);
    expect(file(io, '/work/.git/hooks/pre-commit')).toBe('#!/bin/sh\nnpm test\n');
    expect(file(io, '/work/.gitattributes')).toBe('*.png binary\n');
    expect(config.size).toBe(0);
    expect((await hooks(io, 'uninstall')).out).toEqual(['nothing to remove']);
  });

  it('refuses outside a git work tree', async () => {
    const { io } = setup({}, false);
    const before = io.err().length;
    expect(await run(['link', 'hooks', 'install'], io)).toBe(EXIT.rejected);
    expect(io.err().slice(before)).toContain("Not in a git work tree: the hooks are git's");
  });
});
