import { describe, expect, it } from 'vitest';
import { run } from '../main';
import { EXIT } from '../output/exit-codes';
import { fakeIo, TOKEN, type FakeIo } from '../testing/fake-io';
import { hostDoc, linkHost, textDoc } from '../testing/link-host';

// `[git] commit = none|commit|push` (docs/specs/027-repositories/native-files.md "Git", `[git] commit`, in detail): a
// whole sync that wrote files commits exactly them and the records, names each file in its message, and at `push`
// pushes the branch, never forced: rebased once when the remote moved, left alone when its rules refuse it.

type Git = {
  head?: string | null;
  unstaged?: string;
  upstream?: boolean;
  ahead?: number;
  pushes?: string[];
  rebase?: number;
  commit?: number;
};

function setup(
  mode: string,
  git: Git = {},
  docs = [textDoc('d-plan', 'Plan', { folderId: 'games' })],
) {
  const host = linkHost(docs, [{ id: 'games', name: 'Minigames', parentId: null, teamId: null }]);
  const asked: string[][] = [];
  const pushes = [...(git.pushes ?? [''])];
  const io = fakeIo({
    env: { LIVEDOC_TOKEN: TOKEN },
    routes: [host.route],
    files: {
      '/work/livedoc.toml': `[covers]\nfolder = "games"\n[mirror]\nlevel = "files"\ndir = "docs"\n[git]\ncommit = "${mode}"\n`,
    },
    tool: (_command, args) => {
      const ask = args.slice(2);
      asked.push(ask);
      const said = ask.join(' ');
      if (said === 'rev-parse --absolute-git-dir') return { code: 0, stdout: '/work/.git\n' };
      if (said === 'rev-parse --show-toplevel') return { code: 0, stdout: '/work\n' };
      if (said === 'symbolic-ref --quiet --short HEAD')
        return git.head === null
          ? { code: 1, stdout: '' }
          : { code: 0, stdout: `${git.head ?? 'main'}\n` };
      if (ask[0] === 'diff') return { code: 0, stdout: git.unstaged ?? '' };
      if (ask[0] === 'add') return { code: 0, stdout: '' };
      if (ask[0] === 'commit') return { code: git.commit ?? 0, stdout: '' };
      if (said === 'rev-parse --short HEAD') return { code: 0, stdout: 'abc1234\n' };
      if (said.startsWith('rev-parse --abbrev-ref'))
        return git.upstream === false
          ? { code: 128, stdout: '' }
          : { code: 0, stdout: 'origin/main\n' };
      if (said === 'rev-list --count @{u}..HEAD') return { code: 0, stdout: `${git.ahead ?? 1}\n` };
      if (ask[0] === 'push') {
        const line = pushes.shift() ?? '';
        if (line === 'FAIL') return { code: 1, stdout: '' };
        return { code: line.startsWith('!') ? 1 : 0, stdout: line };
      }
      if (ask[0] === 'pull') return { code: git.rebase ?? 0, stdout: '' };
      return { code: 1, stdout: '' };
    },
  });
  return { host, io, asked };
}

async function sync(io: FakeIo, ...args: string[]) {
  const before = io.out().length;
  const code = await run(['sync', ...args], io);
  return { code, out: io.out().slice(before).split('\n').filter(Boolean) };
}

const said = (asked: string[][], verb: string) => asked.filter((a) => a[0] === verb);
const MOVED = '!\trefs/heads/main:refs/heads/main\t[rejected] (fetch first)';
const REFUSED =
  '!\trefs/heads/main:refs/heads/main\t[remote rejected] (protected branch hook declined)';

describe('sync with [git] commit', () => {
  it('commits exactly the files it wrote and the records, each named in the message', async () => {
    const { io, asked } = setup('commit');
    const { out, code } = await sync(io);
    expect(code).toBe(EXIT.done);
    expect(out.slice(-1)).toEqual(['» committed 2 files: abc1234']);
    const [commit] = said(asked, 'commit');
    expect(commit).toEqual([
      'commit',
      '-q',
      '-m',
      'Docs: sync from LiveDoc\n\ndocs/Plan.fodt rev 1\ndocs/INDEX.md',
      '--',
      'docs/Plan.fodt',
      'docs/INDEX.md',
      '.livedoc',
    ]);
    expect(said(asked, 'push')).toEqual([]);
    // In step: nothing written, nothing committed.
    await sync(io);
    expect(said(asked, 'commit')).toHaveLength(1);
  });

  it('commits nothing at none, on a dry run, or on a detached HEAD', async () => {
    const none = setup('none');
    await sync(none.io);
    expect(said(none.asked, 'commit')).toEqual([]);
    const dry = setup('commit');
    await sync(dry.io, '--dry-run');
    expect(said(dry.asked, 'commit')).toEqual([]);
    const detached = setup('commit', { head: null });
    expect((await sync(detached.io)).out.at(-1)).toBe('» not committed: HEAD is detached');
  });

  it('commits nothing when a link file was staged otherwise before the sync', async () => {
    const { io, asked } = setup('commit', { unstaged: 'docs/Plan.fodt\0' });
    const { out } = await sync(io);
    expect(out.at(-1)).toBe(
      '! docs/Plan.fodt: staged differs from the file; not committed: git add docs/Plan.fodt',
    );
    expect(said(asked, 'commit')).toEqual([]);
  });

  it('says when git refused the commit', async () => {
    const { io } = setup('commit', { commit: 1 });
    expect((await sync(io)).out.at(-1)).toBe(
      '! git commit refused the files this sync wrote; they stay written',
    );
  });

  it('pushes the branch, and only when it is ahead', async () => {
    const pushed = setup('push');
    expect((await sync(pushed.io)).out.slice(-2)).toEqual([
      '» committed 2 files: abc1234',
      '» pushed main',
    ]);
    const level = setup('push', { ahead: 0 });
    await sync(level.io);
    expect(said(level.asked, 'push')).toEqual([]);
  });

  it('rebases once when the remote moved, and keeps the commit local when that is not enough', async () => {
    const moved = setup('push', { pushes: [MOVED, ''] });
    expect((await sync(moved.io)).out.at(-1)).toBe('» pushed main');
    expect(said(moved.asked, 'pull')).toEqual([['pull', '--rebase', '-q']]);
    const still = setup('push', { pushes: [MOVED, MOVED] });
    expect((await sync(still.io)).out.at(-1)).toBe(
      '! push rejected: main; the commit stays local, pushed at the next sync',
    );
    const failed = setup('push', { pushes: ['FAIL'] });
    expect((await sync(failed.io)).out.at(-1)).toBe(
      '! push rejected: main; the commit stays local, pushed at the next sync',
    );
    const conflicted = setup('push', { pushes: [MOVED], rebase: 1 });
    expect((await sync(conflicted.io)).out.at(-1)).toBe(
      '! push rejected: main moved and the rebase conflicts; the commit stays local',
    );
    expect(said(conflicted.asked, 'rebase')).toEqual([['rebase', '--abort']]);
  });

  it('stops pushing a branch whose remote refuses it, and names a branch without an upstream', async () => {
    const refused = setup('push', { pushes: [REFUSED] });
    expect((await sync(refused.io)).out.at(-1)).toBe(
      '! main refuses pushes: set [git] commit = "none" for this link',
    );
    refused.host.write('d-plan', 'more');
    await sync(refused.io);
    expect(said(refused.asked, 'push')).toHaveLength(1);
    const lone = setup('push', { upstream: false });
    expect((await sync(lone.io)).out.at(-1)).toBe('! no upstream: git push -u origin main once');
  });

  it('commits nothing outside a git work tree', async () => {
    const { io, asked } = setup('commit');
    const tool = asked;
    io.runTool = async () => null;
    await sync(io);
    expect(said(tool, 'commit')).toEqual([]);
  });

  it('names a file without a revision, skips a partial record, and stages no records it has none of', async () => {
    const canvas = setup('commit', {}, [hostDoc('d-map', 'Map', { folderId: 'games' })]);
    canvas.io.fileMap.set('/work/.livedoc/main/zzz.json', { data: '{"path":1}', mode: 0o644 });
    await sync(canvas.io);
    const [commit] = said(canvas.asked, 'commit');
    expect(commit![3]).toBe(
      'Docs: sync from LiveDoc\n\ndocs/map.livedoc.json\ndocs/map.md\ndocs/INDEX.md',
    );
    const bare = setup('commit', {}, [hostDoc('d-map', 'Map', { folderId: 'games' })]);
    await sync(bare.io);
    expect(said(bare.asked, 'commit')[0]!.slice(5)).toEqual([
      'docs/map.livedoc.json',
      'docs/map.md',
      'docs/INDEX.md',
    ]);
  });
});
