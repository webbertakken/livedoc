// Who pays for a written row (docs/specs/016-platform/written-rows.md "Who pays"): resolved once by the worker, then
// carried to the rooms and the counter as a group and a salted hash, so neither holds an address or an account id.
import { isAccountIdShape, sha256Hex } from '@livedoc/api-schema';
import { clientDayNetwork, clientIp } from '../client-ip';
import type { Env } from '../types';
import { NEW_ACCOUNT_MS } from './ceilings';

export const PAYER_GROUPS = ['guest', 'new-account', 'account', 'operator', 'house'] as const;
export type PayerGroup = (typeof PAYER_GROUPS)[number];

export type Payer = { readonly group: PayerGroup; readonly key: string };

/** Names the payer on a worker's fetch of a room. */
export const PAYER_HEADER = 'X-Written-Rows-Payer';
/** Names who pays for a session's changes on the socket's upgrade; only the worker sets it (room-session.ts). */
export const SESSION_PAYER_HEADER = 'X-Verified-Payer';

const KEY = /^[0-9a-z]{1,64}$/;

export const Payer = {
  /** Work nobody asked for: the scheduled jobs, the webhooks. */
  house: { group: 'house', key: 'house' } as Payer,

  /** A session that names no payer: a guest like any other, so a way in that forgets to say has a ceiling too. */
  unnamed: { group: 'guest', key: 'unnamed' } as Payer,

  /** As a header, a ticket's column or an RPC argument. */
  write: (payer: Payer): string => `${payer.group}:${payer.key}`,

  read: (written: string | null | undefined): Payer | null => {
    const [group, key, ...rest] = (written ?? '').split(':');
    const known = PAYER_GROUPS.find((g) => g === group);
    return known && key && KEY.test(key) && rest.length === 0 ? { group: known, key } : null;
  },

  /** Whether a ceiling can stop this payer. */
  isCapped: (payer: Payer): payer is Payer & { group: Exclude<PayerGroup, 'operator' | 'house'> } =>
    payer.group !== 'operator' && payer.group !== 'house',

  /**
   * Whether this payer goes on while the counter cannot be asked: an account a person has had for a while does, a
   * guest and a new account do not, or an outage of the counter would open the hole it closes.
   */
  goesOnUncounted: (payer: Payer): boolean =>
    payer.group !== 'guest' && payer.group !== 'new-account',
} as const;

async function keyOf(env: Env, name: string): Promise<string> {
  const salted = `written-rows:${env.BETTER_AUTH_SECRET ?? ''}:${name}`;
  return (await sha256Hex(new TextEncoder().encode(salted))).slice(0, 32);
}

export async function guestPayer(env: Env, request: Request): Promise<Payer> {
  return {
    group: 'guest',
    key: await keyOf(env, `network:${clientDayNetwork(clientIp(request))}`),
  };
}

// What the isolate remembers, so a write costs no read of its own: when an account was made never changes, and who owns
// the Bug Tracker hardly ever does.
const OPERATOR_REMEMBERED_MS = 10 * 60_000;
const ACCOUNTS_REMEMBERED = 1_000;
type Remembered = { made: Map<string, number>; operator: { id: string | null; at: number } | null };
const remembered = new WeakMap<object, Remembered>();

function memoryOf(env: Env): Remembered {
  const known = remembered.get(env.DB);
  if (known) return known;
  const fresh: Remembered = { made: new Map(), operator: null };
  remembered.set(env.DB, fresh);
  return fresh;
}

async function operatorId(env: Env, now: number): Promise<string | null> {
  if (!env.BUG_REPORT_DOCUMENT_ID) return null;
  const memory = memoryOf(env);
  if (memory.operator && now - memory.operator.at < OPERATOR_REMEMBERED_MS)
    return memory.operator.id;
  const row = await env.DB.prepare('SELECT owner_id FROM documents WHERE id = ?')
    .bind(env.BUG_REPORT_DOCUMENT_ID)
    .first<{ owner_id: string }>();
  memory.operator = { id: row?.owner_id ?? null, at: now };
  return memory.operator.id;
}

async function madeAt(env: Env, accountId: string): Promise<number | null> {
  const { made } = memoryOf(env);
  const known = made.get(accountId);
  if (known !== undefined) return known;
  const row = await env.DB.prepare('SELECT "createdAt" AS made FROM identity_users WHERE id = ?')
    .bind(accountId)
    .first<{ made: string | number }>();
  const at = row ? new Date(row.made).getTime() : Number.NaN;
  if (!Number.isFinite(at)) return null;
  if (made.size >= ACCOUNTS_REMEMBERED) made.clear();
  made.set(accountId, at);
  return at;
}

export async function accountPayer(env: Env, accountId: string, now: number): Promise<Payer> {
  const key = await keyOf(env, `account:${accountId}`);
  try {
    if ((await operatorId(env, now)) === accountId) return { group: 'operator', key };
    const made = await madeAt(env, accountId);
    const isNew = made === null || now - made < NEW_ACCOUNT_MS;
    return { group: isNew ? 'new-account' : 'account', key };
  } catch (error) {
    // The database cannot say: the account keeps its own ceiling, which its key alone decides.
    console.warn('[written-rows] account.unread', { error: String(error) });
    return { group: 'account', key };
  }
}

/** `owner`: the account a credential proved, or null for everybody else, whose network pays. */
export function payerOf(
  env: Env,
  request: Request,
  owner: string | null,
  now: number,
): Promise<Payer> {
  return owner && isAccountIdShape(owner)
    ? accountPayer(env, owner, now)
    : guestPayer(env, request);
}
