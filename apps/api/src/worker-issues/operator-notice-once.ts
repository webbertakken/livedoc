// A notice to the operator that is worth one email a day (docs/specs/016-platform/read-limit.md "Webber hears of it"),
// however many requests and isolates run into what it tells. The ledger remembers, as D1 may be what is in trouble.
import type { OperatorNotice } from '../email/operator-notice-email';
import type { Env } from '../types';
import { ledgerCall, workerIssuesLedger } from './ledger-client';
import { tellOperator } from './operator-notice';
import { utcDayOf } from './utc-day';

// An isolate asks the ledger about one name again after this long at the soonest.
const ASKED_AGAIN_MS = 5 * 60_000;
const askedAt = new Map<string, number>();

/** Never throws. */
export async function tellOperatorOnceADay(
  env: Env,
  name: string,
  notice: OperatorNotice,
  now: number,
): Promise<void> {
  if (now - (askedAt.get(name) ?? -Infinity) < ASKED_AGAIN_MS) return;
  askedAt.set(name, now);
  const ledger = workerIssuesLedger(env);
  const key = `notice:${name}:${utcDayOf(now)}`;
  if ((await ledgerCall(ledger, 'claim_notice', (l) => l.claim(key, now))) !== 'new') return;
  if (!(await tellOperator(env, notice, now)))
    await ledgerCall(ledger, 'release_notice', (l) => l.release(key));
}

/** For tests: an isolate that has told nothing. */
export function forgetNotices(): void {
  askedAt.clear();
}
