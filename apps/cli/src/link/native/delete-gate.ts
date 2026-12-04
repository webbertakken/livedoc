// Where a delete made in the repository reaches LiveDoc (docs/specs/027-repositories/native-files.md "Deletes"):
// outside a git work tree, and on the main git branch, `[git] branch` or the remote's default branch. Elsewhere it
// waits until it reaches the main git branch, as document branches are not built.

import type { CliIo } from '../../io';
import { gitDefaultBranch, gitHeadOf } from '../git';
import type { LinkFile } from '../link-file';

export type DeleteGate =
  | { acts: true }
  | { acts: false; why: 'branch'; branch: string; main: string }
  | { acts: false; why: 'detached' }
  | { acts: false; why: 'unknown-main' };

export async function deleteGateOf(io: CliIo, link: LinkFile, dir: string): Promise<DeleteGate> {
  const head = await gitHeadOf(io, dir);
  if (head.kind === 'outside') return { acts: true };
  if (head.kind === 'detached') return { acts: false, why: 'detached' };
  const main = link.git.branch ?? (await gitDefaultBranch(io, dir));
  if (main === null) return { acts: false, why: 'unknown-main' };
  return head.branch === main
    ? { acts: true }
    : { acts: false, why: 'branch', branch: head.branch, main };
}
