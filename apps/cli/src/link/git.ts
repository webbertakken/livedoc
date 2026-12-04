// The git a sync asks (docs/specs/027-repositories/repository-link.md,
// "`link init`"; native-files.md "Adopting files", "Deletes"): the work tree's git directory, a move git records,
// whether the repository has a remote, the paths git ignores, the branch HEAD is on and the remote's default branch. Each
// runs `git -C <dir> …` without a shell; a missing git or a refusal answers as if there were no work tree (RL8, RL9,
// RL40).

import type { CliIo } from '../io';

const git = (io: CliIo, dir: string, args: readonly string[]) =>
  io.runTool('git', ['-C', dir, ...args], '');

// `git rev-parse --absolute-git-dir`: each worktree answers its own; null outside a work tree or without git.
export async function gitDirOf(io: CliIo, dir: string): Promise<string | null> {
  const run = await git(io, dir, ['rev-parse', '--absolute-git-dir']);
  return run?.code === 0 && run.stdout.trim() ? run.stdout.trim() : null;
}

// `git mv`, paths relative to `root`; false when git refused (an untracked file, a locked index) or is absent.
export async function gitMove(io: CliIo, root: string, from: string, to: string): Promise<boolean> {
  const run = await git(io, root, ['mv', '--', from, to]);
  return run?.code === 0;
}

// `git remote` with any output: yes; none: no; no git or no work tree: unknown.
export async function gitRemote(io: CliIo, dir: string): Promise<'yes' | 'no' | 'unknown'> {
  const run = await git(io, dir, ['remote']);
  if (run?.code !== 0) return 'unknown';
  return run.stdout.trim() ? 'yes' : 'no';
}

/** Where HEAD is: on a branch, detached, or no work tree at all (branch-binding.md "The binding"). */
export type GitHead =
  { kind: 'branch'; branch: string } | { kind: 'detached' } | { kind: 'outside' };

// `git symbolic-ref --quiet --short HEAD`, after the work tree is known.
export async function gitHeadOf(io: CliIo, dir: string): Promise<GitHead> {
  if ((await gitDirOf(io, dir)) === null) return { kind: 'outside' };
  const run = await git(io, dir, ['symbolic-ref', '--quiet', '--short', 'HEAD']);
  return run?.code === 0 ? { kind: 'branch', branch: run.stdout.trim() } : { kind: 'detached' };
}

// The remote's default branch as the clone knows it (`origin/HEAD`), less the remote's name; null when unknown.
export async function gitDefaultBranch(io: CliIo, dir: string): Promise<string | null> {
  const run = await git(io, dir, [
    'symbolic-ref',
    '--quiet',
    '--short',
    'refs/remotes/origin/HEAD',
  ]);
  return run?.code === 0 ? run.stdout.trim().replace(/^origin\//, '') : null;
}

// `git diff --name-only -z -- <paths>`: the paths whose staged content differs from the work tree (repository-link.md
// "The hooks", partial staging); none outside a work tree or without git.
export async function gitUnstaged(
  io: CliIo,
  dir: string,
  paths: readonly string[],
): Promise<string[]> {
  const run = await git(io, dir, ['diff', '--name-only', '-z', '--', ...paths]);
  return run?.code === 0 ? run.stdout.split('\0').filter((p) => p !== '') : [];
}

// `git add -A -- <paths>`: each path staged as the work tree holds it, a removed one as removed; false when git refused.
export async function gitStage(io: CliIo, dir: string, paths: readonly string[]): Promise<boolean> {
  if (paths.length === 0) return true;
  const run = await git(io, dir, ['add', '-A', '--', ...paths]);
  return run?.code === 0;
}

// `git rev-parse --show-toplevel`: the work tree's top; null outside one or without git.
export async function gitTopLevel(io: CliIo, dir: string): Promise<string | null> {
  const run = await git(io, dir, ['rev-parse', '--show-toplevel']);
  return run?.code === 0 && run.stdout.trim() ? run.stdout.trim() : null;
}

// `git rev-parse --git-path hooks`, absolute: where git runs this work tree's hooks (`core.hooksPath` kept).
export async function gitHooksDir(io: CliIo, top: string): Promise<string | null> {
  const run = await git(io, top, ['rev-parse', '--path-format=absolute', '--git-path', 'hooks']);
  return run?.code === 0 && run.stdout.trim() ? run.stdout.trim() : null;
}

// `git config <key>` read, set or unset in the clone's own config; a read answers null when unset.
export async function gitConfig(
  io: CliIo,
  top: string,
  key: string,
  value?: string | null,
): Promise<string | null> {
  const args = value === undefined ? [key] : value === null ? ['--unset', key] : [key, value];
  const run = await git(io, top, ['config', '--local', ...args]);
  return run?.code === 0 ? run.stdout.trim() : null;
}

// The branch's upstream (`@{u}`), as `origin/main`; null when it has none.
export async function gitUpstream(io: CliIo, top: string): Promise<string | null> {
  const run = await git(io, top, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', '@{u}']);
  return run?.code === 0 && run.stdout.trim() ? run.stdout.trim() : null;
}

// How many commits the branch holds that its upstream lacks.
export async function gitAhead(io: CliIo, top: string): Promise<number> {
  const run = await git(io, top, ['rev-list', '--count', '@{u}..HEAD']);
  return run?.code === 0 ? Number(run.stdout.trim()) : 0;
}

// `git commit -q -m <message> -- <paths>`: exactly those paths, anything else staged left staged; the short sha made,
// or null when git refused.
export async function gitCommit(
  io: CliIo,
  dir: string,
  message: string,
  paths: readonly string[],
): Promise<string | null> {
  const run = await git(io, dir, ['commit', '-q', '-m', message, '--', ...paths]);
  if (run?.code !== 0) return null;
  const sha = await git(io, dir, ['rev-parse', '--short', 'HEAD']);
  return sha!.stdout.trim();
}

/** A push's outcome, read from `--porcelain`: pushed (or nothing to push), the remote moved, or its rules refused it. */
export type PushOutcome = 'pushed' | 'moved' | 'refused' | 'failed';

// `git push --porcelain`, never forced.
export async function gitPush(io: CliIo, top: string): Promise<PushOutcome> {
  const run = await git(io, top, ['push', '--porcelain']);
  if (run === null) return 'failed';
  const rejected = run.stdout.split('\n').find((l) => l.startsWith('!'));
  if (rejected === undefined) return run.code === 0 ? 'pushed' : 'failed';
  return rejected.includes('[remote rejected]') ? 'refused' : 'moved';
}

// `git pull --rebase` onto the fetched upstream; a rebase that conflicts is aborted. True when it rebased.
export async function gitRebaseOnUpstream(io: CliIo, top: string): Promise<boolean> {
  const run = await git(io, top, ['pull', '--rebase', '-q']);
  if (run?.code === 0) return true;
  await git(io, top, ['rebase', '--abort']);
  return false;
}

// `git check-ignore -z --stdin`, paths relative to `dir`: the ones git ignores (native-files.md "Adopting files").
// It answers 1 when none is ignored; outside a work tree or without git, nothing is.
export async function gitIgnored(
  io: CliIo,
  dir: string,
  paths: readonly string[],
): Promise<Set<string>> {
  if (paths.length === 0) return new Set();
  const run = await io.runTool(
    'git',
    ['-C', dir, 'check-ignore', '-z', '--stdin'],
    paths.map((p) => `${p}\0`).join(''),
  );
  if (run?.code !== 0) return new Set();
  return new Set(run.stdout.split('\0').filter((p) => p !== ''));
}
