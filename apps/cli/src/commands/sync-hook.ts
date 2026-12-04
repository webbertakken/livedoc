// `sync --hook`, the pre-commit hook (docs/specs/027-repositories/repository-link.md "The hooks"): partial staging
// refused first; one sync of each link within SYNC_HOOK_BUDGET_MS of reading LiveDoc; then `git add` of exactly the
// files it wrote and the link's records. Never in the way: past the budget, or when LiveDoc cannot be reached, the
// commit carries the files as they were, unless the link asks `[hooks] block`.

import { posix } from 'node:path';
import type { CliIo } from '../io';
import { CliError } from '../output/cli-error';
import { EXIT, type ExitCode } from '../output/exit-codes';
import { SYNC_HOOK_BUDGET_MS, SYNC_RECORDS_DIR } from '../link/constants';
import { gitStage, gitUnstaged } from '../link/git';
import type { LinkFile } from '../link/link-file';
import type { PassResult } from '../link/sync-run';

const refused = (message: string) =>
  new CliError({ exit: EXIT.rejected, code: 'partial_staging', message });

/** The line a hook prints when the commit goes on without a sync. */
export const passThroughLine = (why: string) =>
  `livedoc: the commit carries the files as they were (${why})`;

// The paths the link owns, relative to its root: its directory and its records.
const ownedPaths = (link: LinkFile) => [link.mirror.dir, SYNC_RECORDS_DIR];

/** Refuses a commit that would carry what the person did not stage (partial staging, or a commit with its own index). */
export async function refusePartialStaging(io: CliIo, links: readonly LinkFile[]): Promise<void> {
  if (io.env.GIT_INDEX_FILE)
    throw refused(
      "this commit has its own index; git add the link's files, then commit without -o",
    );
  for (const link of links) {
    const [path] = await gitUnstaged(io, link.root, ownedPaths(link));
    if (path !== undefined)
      throw refused(`${path}: staged differs from the file; git add ${path}, then commit`);
  }
}

/**
 * After a hook's pass: the files it wrote staged, or the pass-through line; the hook's exit, which is the pass's own
 * failure only under `[hooks] block`.
 */
export async function afterHookPass(
  io: CliIo,
  link: LinkFile,
  result: PassResult,
): Promise<{ lines: string[]; exit: ExitCode }> {
  const failed = result.exit === EXIT.failure || result.exit === EXIT.rateLimited;
  if (result.overBudget) {
    const line = passThroughLine(`LiveDoc took longer than ${SYNC_HOOK_BUDGET_MS / 1000} s`);
    return { lines: [line], exit: link.hooks.block ? EXIT.failure : EXIT.done };
  }
  const written = [...result.touched.keys()].map((abs) => posix.relative(link.root, abs));
  // The records, as the sync keeps them; absent until a native file was written.
  const records = (await io.files.list(posix.join(link.root, SYNC_RECORDS_DIR)))
    ? [SYNC_RECORDS_DIR]
    : [];
  const staged = await gitStage(io, link.root, [...written, ...records]);
  return {
    lines: staged
      ? result.lines
      : [...result.lines, `! git add refused the files this sync wrote; stage them, then commit`],
    exit: link.hooks.block && failed ? result.exit : EXIT.done,
  };
}
