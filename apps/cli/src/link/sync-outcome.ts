// What a pass reports (docs/specs/027-repositories/repository-link.md "Output lines"; native-files.md "Adopting
// files"): each outcome as its line and in the totals, and the exit code the worst of them gives.

import type { VerbContext } from '@livedoc/agent-verbs';
import { EXIT, type ExitCode } from '../output/exit-codes';
import type { LinkFile } from './link-file';
import { actionLine, movedLine, type Totals } from './sync-lines';
import type { SyncAction } from './sync-plan';

export type OutcomeOptions = {
  ctx: VerbContext;
  link: LinkFile;
  host: string;
  dryRun: boolean;
  relocate: boolean;
};

// A file not adopted for a reason its person can fix is refused; one the api failed on is a failure.
const NOT_ADOPTED_REFUSED = new Set(['folder', 'name', 'collides', 'refused']);

export const exitOf = (action: SyncAction): ExitCode =>
  // A file changed as it moved exits as its fold-back does.
  action.kind === 'native-move' && action.then
    ? exitOf(action.then)
    : action.kind === 'folder-remove'
      ? action.failure !== undefined
        ? EXIT.failure
        : action.refused !== undefined
          ? EXIT.rejected
          : EXIT.done
      : action.kind === 'report' && action.reason === 'halted'
        ? EXIT.rejected
        : action.kind === 'not-adopted'
          ? action.why === 'failed'
            ? EXIT.failure
            : NOT_ADOPTED_REFUSED.has(action.why)
              ? EXIT.rejected
              : EXIT.done
          : action.kind === 'transient'
            ? action.exit
            : action.kind === 'refuse' ||
                action.kind === 'held' ||
                action.kind === 'not-moved' ||
                // A merge that left changes unapplied kept the file: it waits on a take, as a refusal does.
                (action.kind === 'native-merge' && action.merged?.written === false)
              ? EXIT.rejected
              : EXIT.done;

export function linesOf(
  actions: readonly SyncAction[],
  options: OutcomeOptions,
  pathOf: (rel: string) => string,
) {
  const lc = {
    pathOf,
    level: options.link.mirror.level,
    relocate: options.relocate,
    linkHost: options.host,
    dryRun: options.dryRun,
  };
  const totals: Totals = { inStep: 0, written: 0, removed: 0, refused: 0, unreadable: 0 };
  const lines: string[] = [];
  // The once-only moves into folder-named directories, said in one line where the first would be.
  let moved = 0;
  let movedAt = -1;
  // A move whose file changed as it moved reports the move, then its fold-back, which counts in the totals.
  const flat = actions.flatMap((a) => (a.kind === 'native-move' && a.then ? [a, a.then] : [a]));
  for (const action of flat) {
    if (action.kind === 'relocate' && action.automatic) {
      if (moved++ === 0) movedAt = lines.push('') - 1;
      options.ctx.log(`relocate ${action.documentId} automatic`);
      continue;
    }
    const line = actionLine(action, lc);
    if (line !== null) lines.push(line);
    if (action.kind === 'none' || action.kind === 'native-none' || action.kind === 'native-rebuild')
      totals.inStep += 1;
    if (
      action.kind === 'write' ||
      action.kind === 'native-write' ||
      action.kind === 'adopt' ||
      (action.kind === 'native-move' && !action.then) ||
      action.kind === 'native-send' ||
      (action.kind === 'native-merge' && action.merged?.written !== false)
    )
      totals.written += 1;
    if (action.kind === 'native-merge' && action.merged?.written === false) totals.refused += 1;
    if (
      action.kind === 'remove' ||
      action.kind === 'lower' ||
      action.kind === 'native-remove' ||
      action.kind === 'native-trash'
    )
      totals.removed += 1;
    if (action.kind === 'refuse' || action.kind === 'held' || action.kind === 'not-moved')
      totals.refused += 1;
    if (action.kind === 'not-moved') options.ctx.log(`move-held ${action.why}`);
    if (action.kind === 'not-adopted' && NOT_ADOPTED_REFUSED.has(action.why)) totals.refused += 1;
    if (action.kind === 'report' && action.reason === 'unreadable') totals.unreadable += 1;
    if (action.kind === 'refuse')
      options.ctx.log(`refused ${action.documentId ?? '-'} ${action.reason}`);
    if (action.kind === 'held')
      options.ctx.log(`refused ${action.documentId} held ${action.broken}`);
    if (action.kind === 'report' && action.reason === 'deleted')
      options.ctx.log(`deleted ${action.documentId}`);
    if (action.kind === 'report' && action.reason === 'local-new') options.ctx.log('local-new');
  }
  if (moved > 0) lines[movedAt] = movedLine(moved, options.dryRun);
  return { lines, totals };
}
