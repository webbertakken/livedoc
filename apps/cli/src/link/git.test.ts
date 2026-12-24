import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  mkdtempSync,
  mkdirSync,
  realpathSync,
  rmSync,
  writeFileSync,
  existsSync,
} from 'node:fs';
import { devNull, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { nodeIo } from '../node-io';
import {
  gitAhead,
  gitCommit,
  gitConfig,
  gitPush,
  gitRebaseOnUpstream,
  gitUpstream,
  gitDefaultBranch,
  gitHooksDir,
  gitTopLevel,
  gitDirOf,
  gitHeadOf,
  gitIgnored,
  gitMove,
  gitRemote,
  gitStage,
  gitUnstaged,
} from './git';
import { linkStateDir } from './local-state';
import { parseLinkFile } from './link-file';

// The git a sync asks, against a real git in a temporary directory
// (docs/specs/027-repositories/repository-link.md); skipped where git is absent.

const hasGit = spawnSync('git', ['--version']).status === 0;
// The machine's own git settings (how it signs a commit) stay out of these repositories.
process.env.GIT_CONFIG_GLOBAL = devNull;
const base = realpathSync(mkdtempSync(join(tmpdir(), 'livedoc-git-')));
const sh = (cwd: string, ...args: string[]) => {
  const run = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (run.status !== 0) throw new Error(run.stderr);
  return run.stdout;
};

afterAll(() => rmSync(base, { recursive: true, force: true }));

describe.skipIf(!hasGit)('git', () => {
  const io = nodeIo();
  const repo = join(base, 'repo');
  mkdirSync(repo);
  sh(repo, 'init', '-q', '-b', 'main');
  sh(repo, 'config', 'user.email', 'agent@example.org');
  sh(repo, 'config', 'user.name', 'Agent');
  writeFileSync(join(repo, 'tracked.json'), '{}');
  writeFileSync(join(repo, 'untracked.json'), '{}');
  sh(repo, 'add', 'tracked.json');
  sh(repo, 'commit', '-q', '-m', 'first');

  it('names each worktree’s own git directory, and none outside a work tree', async () => {
    const worktree = join(base, 'worktree');
    sh(repo, 'worktree', 'add', '-q', worktree);
    expect(await gitDirOf(io, repo)).toBe(join(repo, '.git'));
    expect(await gitDirOf(io, worktree)).toBe(join(repo, '.git/worktrees/worktree'));
    expect(await gitDirOf(io, base)).toBeNull();
    const link = (root: string) =>
      parseLinkFile('[covers]\nfolder = "f"\n', join(root, 'livedoc.toml'));
    const [main, other] = [
      await linkStateDir(io, link(repo)),
      await linkStateDir(io, link(worktree)),
    ];
    expect(main).toMatch(new RegExp(`^${join(repo, '.git/livedoc/')}[0-9a-f]{16}$`));
    expect(other).toMatch(
      new RegExp(`^${join(repo, '.git/worktrees/worktree/livedoc/')}[0-9a-f]{16}$`),
    );
  });

  it('moves a tracked file through git, and refuses an untracked one', async () => {
    mkdirSync(join(repo, 'sub'));
    expect(await gitMove(io, repo, 'tracked.json', 'sub/moved.json')).toBe(true);
    expect(sh(repo, 'status', '--porcelain')).toContain('R  tracked.json -> sub/moved.json');
    expect(await gitMove(io, repo, 'untracked.json', 'sub/u.json')).toBe(false);
    expect(existsSync(join(repo, 'untracked.json'))).toBe(true);
  });

  it('knows whether the repository has a remote', async () => {
    expect(await gitRemote(io, repo)).toBe('no');
    sh(repo, 'remote', 'add', 'origin', 'https://example.org/repo.git');
    expect(await gitRemote(io, repo)).toBe('yes');
    expect(await gitRemote(io, base)).toBe('unknown');
  });

  it('names the paths git ignores, and none outside a work tree or without git', async () => {
    writeFileSync(join(repo, '.gitignore'), 'build/\n*.tmp\n');
    mkdirSync(join(repo, 'docs'), { recursive: true });
    const paths = ['docs/a.fodt', 'docs/b.tmp', 'build/c.docx', 'docs/with space.odt'];
    expect(await gitIgnored(io, repo, paths)).toEqual(new Set(['docs/b.tmp', 'build/c.docx']));
    expect(await gitIgnored(io, join(repo, 'docs'), ['b.tmp', 'a.fodt'])).toEqual(
      new Set(['b.tmp']),
    );
    expect(await gitIgnored(io, repo, [])).toEqual(new Set());
    expect(await gitIgnored(io, base, ['x.tmp'])).toEqual(new Set());
    const noGit = { ...io, runTool: async () => null };
    expect(await gitIgnored(noGit, repo, ['x.tmp'])).toEqual(new Set());
  });

  it('names the branch HEAD is on, a detached HEAD, and nothing outside a work tree', async () => {
    expect(await gitHeadOf(io, repo)).toEqual({ kind: 'branch', branch: 'main' });
    const sha = sh(repo, 'rev-parse', 'HEAD').trim();
    sh(repo, 'checkout', '-q', '--detach', sha);
    expect(await gitHeadOf(io, repo)).toEqual({ kind: 'detached' });
    sh(repo, 'checkout', '-q', 'main');
    expect(await gitHeadOf(io, base)).toEqual({ kind: 'outside' });
  });

  it('names the remote’s default branch as the clone knows it, or none', async () => {
    expect(await gitDefaultBranch(io, repo)).toBeNull();
    const sha = sh(repo, 'rev-parse', 'HEAD').trim();
    sh(repo, 'update-ref', 'refs/remotes/origin/trunk', sha);
    sh(repo, 'symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/trunk');
    expect(await gitDefaultBranch(io, repo)).toBe('trunk');
    expect(await gitDefaultBranch(io, base)).toBeNull();
  });

  it('names files staged other than the work tree holds, and stages files and removals', async () => {
    mkdirSync(join(repo, 'staged'), { recursive: true });
    writeFileSync(join(repo, 'staged/a.fodt'), 'one');
    writeFileSync(join(repo, 'staged/b.fodt'), 'two');
    expect(await gitStage(io, repo, ['staged'])).toBe(true);
    writeFileSync(join(repo, 'staged/a.fodt'), 'changed');
    expect(await gitUnstaged(io, repo, ['staged'])).toEqual(['staged/a.fodt']);
    rmSync(join(repo, 'staged/b.fodt'));
    expect(await gitStage(io, repo, ['staged/a.fodt', 'staged/b.fodt'])).toBe(true);
    expect(await gitUnstaged(io, repo, ['staged'])).toEqual([]);
    expect(sh(repo, 'diff', '--cached', '--name-status', '--', 'staged')).toContain('a.fodt');
    expect(await gitStage(io, repo, [])).toBe(true);
    expect(await gitStage(io, base, ['x'])).toBe(false);
    expect(await gitUnstaged(io, base, ['x'])).toEqual([]);
  });

  it('names the work tree’s top and hooks directory, and reads, sets and unsets the clone’s config', async () => {
    mkdirSync(join(repo, 'deep/er'), { recursive: true });
    expect(await gitTopLevel(io, join(repo, 'deep/er'))).toBe(repo);
    expect(await gitTopLevel(io, base)).toBeNull();
    expect(await gitHooksDir(io, repo)).toBe(join(repo, '.git/hooks'));
    expect(await gitHooksDir(io, base)).toBeNull();
    expect(await gitConfig(io, repo, 'merge.livedoc.driver')).toBeNull();
    await gitConfig(io, repo, 'merge.livedoc.driver', 'livedoc merge-driver %O %A %B %P');
    expect(await gitConfig(io, repo, 'merge.livedoc.driver')).toBe(
      'livedoc merge-driver %O %A %B %P',
    );
    await gitConfig(io, repo, 'merge.livedoc.driver', null);
    expect(await gitConfig(io, repo, 'merge.livedoc.driver')).toBeNull();
  });

  it('commits paths, pushes never forced, rebases once the remote moved, and reads a refusal', async () => {
    const remote = join(base, 'remote.git');
    sh(base, 'init', '-q', '--bare', '-b', 'main', remote);
    const clone = (name: string) => {
      const dir = join(base, name);
      sh(base, 'clone', '-q', remote, dir);
      sh(dir, 'config', 'user.email', 'agent@example.org');
      sh(dir, 'config', 'user.name', 'Agent');
      return dir;
    };
    const a = clone('a');
    expect(await gitUpstream(io, a)).toBeNull();
    expect(await gitAhead(io, a)).toBe(0);
    writeFileSync(join(a, 'one.txt'), 'one');
    writeFileSync(join(a, 'other.txt'), 'other');
    sh(a, 'add', '-A');
    const sha = await gitCommit(io, a, 'Docs: sync from LiveDoc', ['one.txt']);
    expect(sha).toMatch(/^[0-9a-f]{7,}$/);
    // Anything else staged stays staged.
    expect(sh(a, 'diff', '--cached', '--name-only')).toBe('other.txt\n');
    expect(await gitCommit(io, a, 'nothing', ['missing.txt'])).toBeNull();
    sh(a, 'push', '-q', '-u', 'origin', 'main');
    expect(await gitUpstream(io, a)).toBe('origin/main');
    // Another clone moves the remote; ours is behind and ahead at once.
    const b = clone('b');
    writeFileSync(join(b, 'two.txt'), 'two');
    sh(b, 'add', '-A');
    sh(b, 'commit', '-q', '-m', 'two');
    sh(b, 'push', '-q');
    sh(a, 'commit', '-q', '-m', 'other');
    expect(await gitAhead(io, a)).toBe(1);
    expect(await gitPush(io, a)).toBe('moved');
    expect(await gitRebaseOnUpstream(io, a)).toBe(true);
    expect(await gitPush(io, a)).toBe('pushed');
    // A rebase that conflicts is aborted.
    writeFileSync(join(b, 'one.txt'), 'theirs');
    sh(b, 'commit', '-q', '-am', 'theirs');
    sh(b, 'pull', '-q', '--rebase');
    sh(b, 'push', '-q');
    writeFileSync(join(a, 'one.txt'), 'ours');
    sh(a, 'commit', '-q', '-am', 'ours');
    expect(await gitPush(io, a)).toBe('moved');
    expect(await gitRebaseOnUpstream(io, a)).toBe(false);
    expect(existsSync(join(a, '.git/rebase-merge'))).toBe(false);
    // The remote's rules refuse a push.
    writeFileSync(join(remote, 'hooks/pre-receive'), '#!/bin/sh\nexit 1\n');
    chmodSync(join(remote, 'hooks/pre-receive'), 0o755);
    sh(a, 'reset', '-q', '--keep', 'origin/main');
    writeFileSync(join(a, 'three.txt'), 'three');
    sh(a, 'add', 'three.txt');
    sh(a, 'commit', '-q', '-m', 'three');
    expect(await gitPush(io, a)).toBe('refused');
    expect(await gitPush(io, base)).toBe('failed');
    const noGit = { ...io, runTool: async () => null };
    expect(await gitPush(noGit, a)).toBe('failed');
  });
});
