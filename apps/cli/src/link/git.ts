// The git a sync asks (docs/specs/027-repositories/repository-link.md,
// "`link init`"; native-files.md "Adopting files"): the work tree's git directory, a move git records, whether the
// repository has a remote, and the paths git ignores. Each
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
