// A check has an end (docs/specs/024-agents/diagram-lint.md LN41): a heap of boxes or a bundle of lines makes a finding
// of every pair, the square of what is on the tab. Past either limit a check stops, and the report says it did.

import type { ElementId } from '@livedoc/document';
import { LINT_LOOKED_MAX, LINT_REFS_MAX } from './constants';
import type { CheckInput, RawFinding } from './checks/types';

type Subject = { id: ElementId };

/** What `find` finds of each subject in turn, until the findings name LINT_REFS_MAX elements or the check has looked at
 *  LINT_LOOKED_MAX neighbours. */
export function collect<T extends Subject>(
  ctx: CheckInput,
  subjects: Iterable<T>,
  find: (subject: T) => RawFinding[],
): RawFinding[] {
  const out: RawFinding[] = [];
  const before = ctx.near.looked();
  let refs = 0;
  for (const subject of subjects) {
    for (const finding of find(subject)) {
      out.push(finding);
      refs += finding.refs.length;
      if (refs > LINT_REFS_MAX) break;
    }
    if (refs <= LINT_REFS_MAX && ctx.near.looked() - before <= LINT_LOOKED_MAX) continue;
    ctx.stopped(subject.id);
    break;
  }
  return out;
}
