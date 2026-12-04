// `livedoc link merge-driver %O %A %B %P`, the merge driver `link hooks install` registers (docs/specs/027-repositories/
// repository-link.md "The merge driver", The records; native-files.md "The sync record"): offline, it merges git's
// three copies. Two valid records of one document branch keep the higher revision, written as it is; equal revisions
// that differ, or a copy that is no valid record, are a conflict: ours kept, exit 1, said on stderr. Any other path
// merges as git merges text (`git merge-file`), so a driver registered too widely never loses a change.

import { posix } from 'node:path';
import type { CliIo } from '../io';
import { EXIT } from '../output/exit-codes';
import { SyncRecord } from '../link/sync-record';

type DriverInput = { base: string; ours: string; theirs: string; path: string };

const RECORD_PATH = /(^|\/)\.livedoc\/.+\.json$/;

// A record copy as git hands it: its text parsed for the document its file names.
function recordOf(text: string | null, path: string) {
  if (text === null) return null;
  const parsed = SyncRecord.parse(text, posix.basename(path, '.json'));
  return parsed.ok ? parsed.record : null;
}

export async function mergeDriver(
  io: CliIo,
  input: DriverInput,
): Promise<{ lines: string[]; exit: number }> {
  const at = (p: string) => posix.resolve(io.cwd, p);
  if (!RECORD_PATH.test(input.path)) {
    const run = await io.runTool(
      'git',
      [
        'merge-file',
        '-L',
        'ours',
        '-L',
        'base',
        '-L',
        'theirs',
        at(input.ours),
        at(input.base),
        at(input.theirs),
      ],
      '',
    );
    return { lines: [], exit: run?.code === 0 ? EXIT.done : EXIT.rejected };
  }
  const [oursText, theirsText] = [
    await io.files.read(at(input.ours)),
    await io.files.read(at(input.theirs)),
  ];
  const ours = recordOf(oursText, input.path);
  const theirs = recordOf(theirsText, input.path);
  const conflict = (why: string) => {
    io.stderr(`livedoc: ${input.path}: ${why}; ours kept, resolve it by syncing again\n`);
    return { lines: [], exit: EXIT.rejected };
  };
  if (ours === null || theirs === null) return conflict('not a sync record on both sides');
  if (ours.document !== theirs.document || (ours.branch ?? null) !== (theirs.branch ?? null))
    return conflict('records of different documents or branches');
  if (ours.rev === theirs.rev)
    return oursText === theirsText
      ? { lines: [], exit: EXIT.done }
      : conflict(`both at revision ${ours.rev}, but different`);
  if (theirs.rev > ours.rev) await io.files.write(at(input.ours), SyncRecord.text(theirs));
  return { lines: [], exit: EXIT.done };
}
