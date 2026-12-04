// What a sync does with git after writing (docs/specs/027-repositories/native-files.md "Git", `[git] commit`, in
// detail): at `commit` or `push`, the paths a whole sync touched and the link's records committed as one commit on the
// checked-out branch, its message naming each file and a native file's revision; at `push`, the branch pushed to its
// upstream, never forced: rebased and pushed once more when the remote moved, remembered and left alone when its
// rules refuse it. Partial staging is read before the pass (`stagedOtherwise`): such a link commits nothing.

import { posix } from 'node:path';
import type { CliIo } from '../io';
import { SYNC_RECORDS_DIR } from './constants';
import {
  gitAhead,
  gitCommit,
  gitHeadOf,
  gitPush,
  gitRebaseOnUpstream,
  gitStage,
  gitTopLevel,
  gitUnstaged,
  gitUpstream,
} from './git';
import type { LinkFile } from './link-file';
import { linkStateDir } from './local-state';
import type { PassResult } from './sync-run';
import { readSyncRecords } from './sync-records';

/** The commit message's first line. */
export const SYNC_COMMIT_SUBJECT = 'Docs: sync from LiveDoc';

// The branches this clone stops pushing once their remote's rules refused a push.
const REFUSED_FILE = 'push-refused.json';

/** A link file staged other than the work tree holds, read before the pass: then the link commits nothing. */
export async function stagedOtherwise(io: CliIo, link: LinkFile): Promise<string | null> {
  if (link.git.commit === 'none') return null;
  const [path] = await gitUnstaged(io, link.root, [link.mirror.dir, SYNC_RECORDS_DIR]);
  return path ?? null;
}

async function refusedBranches(
  io: CliIo,
  link: LinkFile,
): Promise<{ path: string; branches: string[] }> {
  const path = posix.join(await linkStateDir(io, link), REFUSED_FILE);
  const text = await io.files.read(path);
  return { path, branches: text === null ? [] : (JSON.parse(text) as string[]) };
}

// The message: the subject, then each file from the work tree's top, a native file with its record's revision.
async function messageOf(io: CliIo, link: LinkFile, top: string, paths: readonly string[]) {
  const records = await readSyncRecords(io, link, null);
  const revs = new Map<string, number>();
  for (const read of records.records.values())
    if (read.kind === 'valid')
      revs.set(posix.join(link.root, link.mirror.dir, read.record.path), read.record.rev);
  const lines = paths.map((abs) => {
    const rev = revs.get(abs);
    return `${posix.relative(top, abs)}${rev === undefined ? '' : ` rev ${rev}`}`;
  });
  return [SYNC_COMMIT_SUBJECT, '', ...lines].join('\n');
}

async function push(io: CliIo, link: LinkFile, top: string, branch: string): Promise<string[]> {
  const refused = await refusedBranches(io, link);
  if (refused.branches.includes(branch)) return [];
  if ((await gitUpstream(io, top)) === null)
    return [`! no upstream: git push -u origin ${branch} once`];
  if ((await gitAhead(io, top)) === 0) return [];
  let outcome = await gitPush(io, top);
  if (outcome === 'moved') {
    if (!(await gitRebaseOnUpstream(io, top)))
      return [`! push rejected: ${branch} moved and the rebase conflicts; the commit stays local`];
    outcome = await gitPush(io, top);
  }
  if (outcome === 'pushed') return [`» pushed ${branch}`];
  if (outcome === 'refused') {
    await io.files.write(refused.path, JSON.stringify([...refused.branches, branch]));
    return [`! ${branch} refuses pushes: set [git] commit = "none" for this link`];
  }
  return [`! push rejected: ${branch}; the commit stays local, pushed at the next sync`];
}

/** After a whole sync of `link`: its commit, and its push. Lines to print. */
export async function commitAfterSync(
  io: CliIo,
  link: LinkFile,
  result: PassResult,
  unstaged: string | null,
): Promise<string[]> {
  if (link.git.commit === 'none') return [];
  const top = await gitTopLevel(io, link.root);
  if (top === null) return [];
  const head = await gitHeadOf(io, top);
  if (head.kind !== 'branch') return ['» not committed: HEAD is detached'];
  if (unstaged !== null)
    return [`! ${unstaged}: staged differs from the file; not committed: git add ${unstaged}`];
  const lines: string[] = [];
  const touched = [...result.touched.keys()];
  if (touched.length > 0) {
    const records = (await io.files.list(posix.join(link.root, SYNC_RECORDS_DIR)))
      ? [SYNC_RECORDS_DIR]
      : [];
    const paths = [...touched.map((abs) => posix.relative(link.root, abs)), ...records];
    await gitStage(io, link.root, paths);
    const sha = await gitCommit(io, link.root, await messageOf(io, link, top, touched), paths);
    lines.push(
      sha === null
        ? '! git commit refused the files this sync wrote; they stay written'
        : `» committed ${touched.length} files: ${sha}`,
    );
  }
  if (link.git.commit === 'push') lines.push(...(await push(io, link, top, head.branch)));
  return lines;
}
