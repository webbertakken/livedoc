// The ceilings on what is kept, in bytes (docs/specs/016-platform/kept-bytes.md "The ceilings"). The triggers read them
// from `kept_limits`, which migration 0140 fills with these numbers and `syncKeptLimits` keeps to them.
import { guestKeySecret } from '../auth/guest-key';
import type { Env } from '../types';
import { writeOnceMore } from '../ask-once-more';
import type { KeptStore } from './kept-tables';

const MB = 1_000_000;
const GB = 1_000 * MB;

/** What Cloudflare lets one D1 database hold (https://developers.cloudflare.com/d1/platform/limits/). */
export const DATABASE_MAX_BYTES = 10 * GB;

/** Past this share of it guests add nothing large, and past the second nobody does. */
export const CLOSED_TO_GUESTS_SHARE = 0.4;
export const CLOSED_TO_EVERYONE_SHARE = 0.7;

/** An addition no larger than this may go to twice every ceiling, and goes on whatever the database's size. */
export const SMALL_BYTES = 4_096;

export type KeptLimits = {
  /** What one guest, and one account, may keep; null for no ceiling here. */
  readonly guestBytes: number | null;
  readonly accountBytes: number | null;
  /** What may be added in a UTC day by the guests of one network, by all guests, and by accounts of under a week. */
  readonly networkDayBytes: number | null;
  readonly guestsDayBytes: number | null;
  readonly newAccountsDayBytes: number | null;
};

/** The hosted ceilings. An owner's own files are held to `FILE_MAX_BYTES_PER_OWNER` (blob-store/allowance.ts). */
export const KEPT_LIMITS: Readonly<Record<KeptStore, KeptLimits>> = {
  database: {
    guestBytes: 10 * MB,
    accountBytes: 100 * MB,
    networkDayBytes: 20 * MB,
    guestsDayBytes: 200 * MB,
    newAccountsDayBytes: 500 * MB,
  },
  files: {
    guestBytes: null,
    accountBytes: null,
    networkDayBytes: 500 * MB,
    guestsDayBytes: 3 * GB,
    newAccountsDayBytes: 20 * GB,
  },
  rooms: {
    guestBytes: 200 * MB,
    accountBytes: 10 * GB,
    networkDayBytes: 500 * MB,
    guestsDayBytes: 5 * GB,
    newAccountsDayBytes: 20 * GB,
  },
};

/** The ceilings this deployment has: where nobody can sign in, a guest is as good as an account. */
export function keptLimitsOf(env: Env, store: KeptStore): KeptLimits {
  const limits = KEPT_LIMITS[store];
  if (guestKeySecret(env) !== null) return limits;
  return {
    ...limits,
    guestBytes: limits.accountBytes,
    networkDayBytes: null,
    guestsDayBytes: null,
  };
}

export type ClosedTo = 'none' | 'guests' | 'everyone';

export function closedToAt(databaseBytes: number): ClosedTo {
  const share = databaseBytes / DATABASE_MAX_BYTES;
  if (share >= CLOSED_TO_EVERYONE_SHARE) return 'everyone';
  return share >= CLOSED_TO_GUESTS_SHARE ? 'guests' : 'none';
}

/** Writes the deployment's ceilings, and whom the database's size closes it to, where they differ. */
export async function syncKeptLimits(env: Env, databaseBytes: number): Promise<void> {
  const closed = closedToAt(databaseBytes);
  const rows = (Object.keys(KEPT_LIMITS) as KeptStore[]).map((store) => ({
    store,
    ...keptLimitsOf(env, store),
    closedTo: store === 'database' ? closed : 'none',
  }));
  const columns = {
    guest_bytes: 'guestBytes',
    account_bytes: 'accountBytes',
    network_day_bytes: 'networkDayBytes',
    guests_day_bytes: 'guestsDayBytes',
    new_accounts_day_bytes: 'newAccountsDayBytes',
    small_bytes: 'smallBytes',
    closed_to: 'closedTo',
  };
  const names = Object.keys(columns).join(', ');
  const follow = env.DB.prepare(
    `UPDATE kept_limits SET (${names}) = (
       SELECT ${Object.values(columns)
         .map((key) => `value ->> '${key}'`)
         .join(', ')}
         FROM json_each(?1) WHERE value ->> 'store' = kept_limits.store)
      WHERE (${names}) IS NOT (
       SELECT ${Object.values(columns)
         .map((key) => `value ->> '${key}'`)
         .join(', ')}
         FROM json_each(?1) WHERE value ->> 'store' = kept_limits.store)
     RETURNING store, closed_to`,
  ).bind(JSON.stringify(rows.map((row) => ({ ...row, smallBytes: SMALL_BYTES }))));
  const { results } = await writeOnceMore(() => follow.all<{ store: string; closed_to: string }>());
  for (const row of results)
    console.warn(`[kept-bytes] limits_set store=${row.store} closed_to=${row.closed_to}`);
}
