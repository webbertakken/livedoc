// A document read that failed during a pass (docs/specs/027-repositories/repository-link.md "One sync pass"): a
// refused credential stops the pass; anything else is that document's transient failure, its files kept.

import type { VerbContext } from '@livedoc/agent-verbs';
import { ApiError } from '@livedoc/api-client';
import { EXIT } from '../output/exit-codes';
import { failureOf } from '../output/failure-of';
import type { SyncAction } from './sync-plan';

export function transientOfRead(
  ctx: VerbContext,
  host: string,
  doc: { documentId: string; name: string },
  err: unknown,
): SyncAction {
  const failure = failureOf(err, host);
  if (failure.exit === EXIT.auth) throw err;
  ctx.log(`transient ${doc.documentId} ${err instanceof ApiError ? err.status : 'network'}`);
  return {
    kind: 'transient',
    documentId: doc.documentId,
    name: doc.name,
    failure: failure.message,
    exit: failure.exit === EXIT.rateLimited ? EXIT.rateLimited : EXIT.failure,
    reason: failure.code,
  };
}
