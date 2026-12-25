// Something the product must tell its operator (docs/specs/014-identity/transactional-email.md "Operator notice"): the way
// a worker issue's email goes, to the same address, which the ledger remembers while D1 is down. The caller says how
// often: this sends each notice it is given.
import { emailEnabled, sendEmail } from '../email/client';
import { operatorNoticeEmail, type OperatorNotice } from '../email/operator-notice-email';
import type { Env } from '../types';
import { workerIssuesLedger } from './ledger-client';
import { operatorAddress } from './operator-email';

/** Whether there is nothing more to do: it went, or this host has nobody to tell. Never throws. */
export async function tellOperator(
  env: Env,
  notice: OperatorNotice,
  now: number,
): Promise<boolean> {
  try {
    if (!emailEnabled(env)) return true;
    const to = await operatorAddress(env, workerIssuesLedger(env), now);
    if (!to) {
      console.warn('[operator-notice] no_operator', { subject: notice.subject });
      return true;
    }
    const { sent } = await sendEmail(env, {
      to,
      addressFrom: 'operator',
      ...operatorNoticeEmail(env, notice),
    });
    if (sent) console.info('[operator-notice] sent', { subject: notice.subject });
    else console.error('[operator-notice] failed', { subject: notice.subject });
    return sent;
  } catch (error) {
    console.error('[operator-notice] failed', { subject: notice.subject, error: String(error) });
    return false;
  }
}
