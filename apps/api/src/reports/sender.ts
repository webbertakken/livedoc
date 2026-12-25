// Who sent a report (docs/specs/016-platform/bug-reports.md "Filing" step 3, docs/specs/016-platform/abuse-reports.md
// "Vocabulary", Notifier): the verified account of any credential, else a guest id that proves itself where the host
// signs them, else no one. Never from the report's body. The same reading decides whether a screenshot's viewer is the
// Bug Tracker's owner, so a bare header never passes for anyone. `log` is the kind's log prefix.
import { isAccountIdShape, type BugReporter } from '@livedoc/api-schema';
import { guestSignatureEnforced } from '../auth/guest-rest';
import { verifyOwnerId } from '../auth/owner-signature';
import type { RouteContext } from '../routes/context';

export const ANONYMOUS: BugReporter = { kind: 'anonymous', id: null };

export async function resolveReportSender(ctx: RouteContext, log: string): Promise<BugReporter> {
  if (ctx.verifiedAccountId) return { kind: 'account', id: ctx.verifiedAccountId };
  const guest = ctx.request.headers.get('X-Owner-Id');
  if (!guest) return ANONYMOUS;
  if (isAccountIdShape(guest)) {
    console.warn(`${log} reporter.anonymous`, { why: 'account_id_as_guest' });
    return ANONYMOUS;
  }
  if (
    guestSignatureEnforced(ctx.env) &&
    !(await verifyOwnerId(ctx.env, guest, ctx.request.headers.get('X-Owner-Sig')))
  ) {
    console.warn(`${log} reporter.anonymous`, { why: 'guest_signature' });
    return ANONYMOUS;
  }
  return { kind: 'guest', id: guest };
}
