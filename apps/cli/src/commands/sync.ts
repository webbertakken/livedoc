// `sync [--watch] [--relocate] [--dry-run] [--all]` (docs/specs/027-repositories/repository-link.md "Commands";
//): one pass of each link, its lines and the highest exit; `--watch`
// keeps syncing until Ctrl-C.

import { posix } from 'node:path';
import type { VerbContext } from '@livedoc/agent-verbs';
import { debugLog } from '../debug';
import type { CliIo } from '../io';
import { CliError } from '../output/cli-error';
import { EXIT, type ExitCode } from '../output/exit-codes';
import type { LinkFile } from '../link/link-file';
import { runSyncPass } from '../link/sync-run';
import { watchLink } from '../link/sync-watch';
import { SYNC_HOOK_BUDGET_MS } from '../link/constants';
import { afterHookPass, refusePartialStaging } from './sync-hook';
import { commitAfterSync, stagedOtherwise } from '../link/sync-commit';

type SyncInput = {
  watch?: boolean;
  relocate?: boolean;
  dryRun?: boolean;
  all?: boolean;
  take?: 'file' | 'livedoc';
  paths?: string[];
  hook?: boolean;
};

const usage = (message: string, hint: string) =>
  new CliError({ exit: EXIT.usage, code: 'usage', message, hint });

// `--take file|livedoc <path>…` (native-files.md "A text document"): each path by the link whose directory holds it,
// relative to that directory; a path no link holds is a usage error.
function takesOf(
  io: CliIo,
  links: readonly LinkFile[],
  input: SyncInput,
): Map<LinkFile, Map<string, 'file' | 'livedoc'>> {
  const paths = input.paths ?? [];
  const byLink = new Map<LinkFile, Map<string, 'file' | 'livedoc'>>();
  if (!input.take) {
    if (paths.length > 0)
      throw usage('sync takes paths only with --take', 'livedoc sync --take file <path>');
    return byLink;
  }
  if (paths.length === 0)
    throw usage('--take needs the changed files it settles', 'livedoc sync --take file <path>');
  if (input.watch)
    throw usage(
      '--take settles files once; it cannot be watched',
      'livedoc sync --take file <path>',
    );
  for (const path of paths) {
    const abs = posix.resolve(io.cwd, path);
    const link = links.find((l) => {
      const rel = posix.relative(posix.join(l.root, l.mirror.dir), abs);
      return rel !== '' && !rel.startsWith('..') && !posix.isAbsolute(rel);
    });
    if (!link) throw usage(` is not in a linked directory`, 'livedoc link status');
    const takes = byLink.get(link) ?? new Map<string, 'file' | 'livedoc'>();
    takes.set(posix.relative(posix.join(link.root, link.mirror.dir), abs), input.take);
    byLink.set(link, takes);
  }
  return byLink;
}

export async function syncLinks(
  io: CliIo,
  ctx: VerbContext,
  apiBase: string,
  links: readonly LinkFile[],
  input: SyncInput,
): Promise<{ lines: string[]; exit: number }> {
  if (input.watch && input.dryRun)
    throw new CliError({
      exit: EXIT.usage,
      code: 'usage',
      message: '--dry-run writes nothing, so there is nothing to watch',
      hint: 'livedoc sync --dry-run',
    });
  if (input.hook && (input.watch || input.dryRun || input.take))
    throw usage(
      '--hook syncs once and stages what it wrote; it takes no other mode',
      'livedoc link hooks install',
    );
  const takes = takesOf(io, links, input);
  if (input.hook) await refusePartialStaging(io, links);
  const sync: VerbContext = { ...ctx, log: debugLog(io, 'sync') };
  const options = {
    io,
    ctx: sync,
    host: ctx.host,
    dryRun: Boolean(input.dryRun),
    relocate: Boolean(input.relocate),
  };
  if (input.watch) {
    const exits = await Promise.all(
      links.map((link) => watchLink({ ...options, link, apiBase, command: 'sync --watch' })),
    );
    return { lines: [], exit: Math.max(...exits) };
  }
  const lines: string[] = [];
  let exit: ExitCode = EXIT.done;
  for (const [i, link] of links.entries()) {
    if (input.all) lines.push(...(i > 0 ? [''] : []), posix.relative(io.cwd, link.path));
    // A link that commits reads its staging first: a file staged otherwise is not committed (native-files.md "Git").
    const commits = !input.hook && !input.dryRun;
    const unstaged = commits ? await stagedOtherwise(io, link) : null;
    const result = await runSyncPass({
      ...options,
      link,
      command: input.hook ? 'sync --hook' : 'sync',
      ...(takes.has(link) ? { takes: takes.get(link)! } : {}),
      ...(input.hook ? { budgetMs: SYNC_HOOK_BUDGET_MS } : {}),
    });
    const after = input.hook ? await afterHookPass(io, link, result) : result;
    lines.push(...after.lines);
    if (commits) lines.push(...(await commitAfterSync(io, link, result, unstaged)));
    if (after.exit > exit) exit = after.exit;
  }
  return { lines, exit };
}
