// How often a sign-in code may be asked for (docs/specs/014-identity/auth-and-guest-access.md "How often a code may be
// asked for"). A code is counted when it is asked for, before the one that waits is replaced: a refusal leaves that
// one working, and a code whose mail failed is counted too, because it can be guessed all the same.
import { emailDailyLimit, shareOf } from '../email/ceilings';
import { mailboxOf, takeMailAllowance, type MailLimit } from '../email/mail-allowance';
import type { Env } from '../types';

// What strangers together may have sent to one mailbox, and the part of it one network may take, so that the others
// keep some. The chance to guess a code rests on the day's number. Safe range: 4 to 10 an hour, 8 to 30 a day; the
// network's part above 2 and below the whole.
export const CODES_PER_MAILBOX_PER_HOUR = 6;
export const CODES_PER_MAILBOX_PER_DAY = 12;
export const CODES_PER_NETWORK_AND_MAILBOX_PER_HOUR = 4;
export const CODES_PER_NETWORK_AND_MAILBOX_PER_DAY = 8;

// The part of the provider's day that codes to strangers may take before addresses without an account wait for the
// next one, and the part of it for one network: a room of people signs up from one. A provider's day may touch two of
// ours, so twice this and twice BEST_EFFORT_SHARE (email/ceilings.ts) stay below 1, and accounts keep the rest. Safe
// range: 0.05 to 0.12, and a quarter to a half of it.
export const NEW_ADDRESS_SHARE = 0.1;
export const NEW_ADDRESS_NETWORK_SHARE = 0.05;

export type CodeAsker = {
  /** The address, in lower case. */
  email: string;
  network: string;
  /** Asked from a browser that is signed in to the address, or was before. */
  own: boolean;
};

export type CodeAdmission =
  | { ok: false; nextAt: number }
  // `newAddressesFrom` (ms): only an address with an account is sent this code, others can ask again from then on.
  | { ok: true; newAddressesFrom: number | null };

function mailboxLimits({ email, network, own }: CodeAsker): MailLimit[] {
  const mailbox = mailboxOf(email);
  const strangers = `code-mailbox:${mailbox}`;
  const fromNetwork = `code-network-mailbox:${network}:${mailbox}`;
  const name = own ? `code-own-mailbox:${mailbox}` : strangers;
  const limits: MailLimit[] = [
    { name, per: 'hour', most: CODES_PER_MAILBOX_PER_HOUR },
    { name, per: 'day', most: CODES_PER_MAILBOX_PER_DAY },
  ];
  if (own) return limits;
  return [
    ...limits,
    { name: fromNetwork, per: 'hour', most: CODES_PER_NETWORK_AND_MAILBOX_PER_HOUR },
    { name: fromNetwork, per: 'day', most: CODES_PER_NETWORK_AND_MAILBOX_PER_DAY },
  ];
}

// Every stranger's code counts here, with an account or without one: a count that moved for new addresses alone
// would tell the two apart.
function newAddressLimits(env: Env, network: string): MailLimit[] {
  const daily = emailDailyLimit(env);
  return [
    { name: 'code-total', per: 'day', most: shareOf(daily, NEW_ADDRESS_SHARE) },
    {
      name: `code-network:${network}`,
      per: 'day',
      most: shareOf(daily, NEW_ADDRESS_NETWORK_SHARE),
    },
  ];
}

const kindsOf = (names: string[]) => [...new Set(names.map((name) => name.split(':')[0]))].join();

export async function admitCode(env: Env, asker: CodeAsker, now: number): Promise<CodeAdmission> {
  const mailbox = await takeMailAllowance(env, mailboxLimits(asker), now);
  if (!mailbox.ok) {
    console.warn(`[auth] code_refused ceiling=${kindsOf(mailbox.full)}`);
    return { ok: false, nextAt: mailbox.nextAt };
  }
  if (asker.own) return { ok: true, newAddressesFrom: null };
  const newcomers = await takeMailAllowance(env, newAddressLimits(env, asker.network), now);
  if (newcomers.ok) return { ok: true, newAddressesFrom: null };
  console.warn(`[auth] new_addresses_wait ceiling=${kindsOf(newcomers.full)}`);
  return { ok: true, newAddressesFrom: newcomers.nextAt };
}
