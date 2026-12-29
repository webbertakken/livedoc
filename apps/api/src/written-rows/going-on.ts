// What a paused payer may still do (docs/specs/016-platform/written-rows.md "What goes on"): the methods and the routes
// that go on are named here, so a route nobody thought of stops with the rest.
import { isWriteMethod } from '@livedoc/api-schema';

/**
 * `change`: weighed and admitted before it runs. `goes-on`: runs past a ceiling, within a grace. `read`: always
 * answered, and its own bookkeeping (a visit, an open) is left out once its payer is paused.
 */
export type WriteMode = 'change' | 'goes-on' | 'read';

// Asked with a POST or a PUT, and yet for signing in, opening, reading, exporting or telling Webber something.
const GOING_ON: readonly RegExp[] = [
  /^auth(\/|$)/,
  /^guest-id$/,
  /^oauth\/exchange$/,
  /^workbench\//,
  /^documents\/[^/]+\/room-ticket$/,
  /^documents\/[^/]+\/items\/tally$/,
  /^documents\/[^/]+\/tabs\/[^/]+\/form-preview$/,
  /^drive\/(token|state)$/,
  /^pdf\/(time-stamp|revocation)$/,
  /^timeline\/refresh$/,
  /^(bug|abuse)-reports$/,
  /^worker-issues$/,
  /^notification-links\//,
  /^teams\/invite-decline\//,
];

/** `path`: below `/api/`. */
export function writeModeOf(method: string, path: string): WriteMode {
  // The visit counter is nobody's work: it is left out, never refused.
  if (!isWriteMethod(method) || path === 'events') return 'read';
  if (method === 'DELETE') return 'goes-on';
  return GOING_ON.some((route) => route.test(path)) ? 'goes-on' : 'change';
}
