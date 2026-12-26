// docs/specs/014-identity/transactional-email.md "Ceilings": how many emails may leave, counted in D1 before each one
// goes (mail-allowance.ts). Every email but a sign-in code takes from the deployment's own ceiling, which stays below
// what the provider sends, so a sign-in code always finds room. An email to an address somebody typed also takes from
// the ceilings of the person who typed it, of the mailbox it goes to, and of all such emails together.

import { parsePositiveCap } from '../positive-cap';
import type { Env } from '../types';
import { mailboxOf, takeMailAllowance, type MailLimit } from './mail-allowance';

/**
 * Where a recipient's address comes from: `account` is one its owner verified, `typedBy` one that somebody typed and
 * whose owner has agreed to nothing. The id names who typed it, whatever session asks; null is a visitor. `operator` is
 * the deployment's own operator, told that something broke: that email must leave when D1 is what broke, so nothing is
 * counted here and the worker-issues ledger caps it.
 */
export type AddressFrom = 'account' | 'operator' | { typedBy: string | null };

// The emails a day the provider sends where EMAIL_DAILY_LIMIT names no other number: what Cloudflare Email Service
// allows docs.nu's account.
export const EMAIL_DAILY_LIMIT_DEFAULT = 1000;

// The share of the provider's day that everything but sign-in codes may take, and the part of it that emails to typed
// addresses may take. A provider may count any 24 hours, which touch two UTC days: twice the first share and the
// operator's own emails (at most 240 a day) must stay below its limit. Safe range: 0.1 to 0.35, the second below the
// first.
export const BEST_EFFORT_SHARE = 0.35;
export const TYPED_ADDRESS_SHARE = 0.2;

// Per person: a team of thirty goes out in one hour, and its first reminders fit in the next day's.
// Safe range: at least 30 an hour, and a day at least the hour.
export const TYPED_EMAILS_PER_SENDER_PER_HOUR = 40;
export const TYPED_EMAILS_PER_SENDER_PER_DAY = 60;

// Per mailbox: an invitation and its three reminders are four emails in a month, so two teams fit.
// Safe range: 1 to 5 a day, 4 to 12 a month.
export const TYPED_EMAILS_PER_MAILBOX_PER_DAY = 3;
export const TYPED_EMAILS_PER_MAILBOX_PER_MONTH = 8;

// Per mailbox of an account, whoever causes the email: a tenth of what all of them share, so ten accounts together
// still leave the others theirs, and never fewer than the floor where the provider sends few. Three hours at the
// hourly cap of document notices (TEXT_DOCUMENT_NOTICE_EMAILS_PER_HOUR) fit. Safe range: 0.02 to 0.05, and 5 to 20.
export const ACCOUNT_MAILBOX_SHARE = 0.035;
export const ACCOUNT_MAILBOX_FLOOR = 10;

/** The emails a day the provider sends for this deployment. */
export const emailDailyLimit = (env: Pick<Env, 'EMAIL_DAILY_LIMIT'>): number =>
  parsePositiveCap(env.EMAIL_DAILY_LIMIT) ?? EMAIL_DAILY_LIMIT_DEFAULT;

export const shareOf = (limit: number, share: number): number =>
  Math.max(1, Math.floor(limit * share));

export function emailLimits(
  env: Pick<Env, 'EMAIL_DAILY_LIMIT'>,
  to: string,
  from: Exclude<AddressFrom, 'operator'>,
): MailLimit[] {
  const daily = emailDailyLimit(env);
  const everyEmail: MailLimit = {
    name: 'best-effort-total',
    per: 'day',
    most: shareOf(daily, BEST_EFFORT_SHARE),
  };
  if (from === 'account') {
    const most = Math.max(ACCOUNT_MAILBOX_FLOOR, shareOf(daily, ACCOUNT_MAILBOX_SHARE));
    return [{ name: `account-mailbox:${mailboxOf(to)}`, per: 'day', most }, everyEmail];
  }
  const mailbox = `typed-mailbox:${mailboxOf(to)}`;
  const sender = `typed-sender:${from.typedBy}`;
  return [
    ...(from.typedBy === null
      ? []
      : ([
          { name: sender, per: 'hour', most: TYPED_EMAILS_PER_SENDER_PER_HOUR },
          { name: sender, per: 'day', most: TYPED_EMAILS_PER_SENDER_PER_DAY },
        ] satisfies MailLimit[])),
    { name: mailbox, per: 'day', most: TYPED_EMAILS_PER_MAILBOX_PER_DAY },
    { name: mailbox, per: 'month', most: TYPED_EMAILS_PER_MAILBOX_PER_MONTH },
    { name: 'typed-total', per: 'day', most: shareOf(daily, TYPED_ADDRESS_SHARE) },
    everyEmail,
  ];
}

/** Whether this email may leave, counted if so. Never throws: an email that cannot be counted does not leave. */
export async function takeEmailRoom(env: Env, to: string, from: AddressFrom): Promise<boolean> {
  if (from === 'operator') return true;
  try {
    const answer = await takeMailAllowance(env, emailLimits(env, to, from), Date.now());
    if (answer.ok) return true;
    // The kind of ceiling only: what follows the colon is a person or a mailbox.
    const full = [...new Set(answer.full.map((name) => name.split(':')[0]))];
    console.warn(`[email] held ceiling=${full.join(',')}`);
  } catch (err) {
    console.error('[email] held: the ceilings could not be counted', err);
  }
  return false;
}
