// What the operator reads when a ceiling is met (docs/specs/016-platform/written-rows.md "Webber hears of it").
import type { OperatorNotice } from '../email/operator-notice-email';
import type { Env } from '../types';
import { tellOperator } from '../worker-issues/operator-notice';
import { EARLY_WARNING_ROWS, GROUP_STOPS_AT_ROWS, type CappedGroup } from './ceilings';
import type { FullCeiling } from './full';

export type RowsNews = 'early' | `${CappedGroup}-${FullCeiling}`;

const WHO: Record<CappedGroup, { all: string; one: string }> = {
  guest: { all: 'Guests', one: 'A guest network' },
  'new-account': { all: 'New accounts', one: 'A new account' },
  account: { all: 'All accounts but yours', one: 'An account' },
};

const millions = (rows: number): string => `${(rows / 1_000_000).toFixed(1)} million`;

function whatHappened(news: RowsNews): { subject: string; what: string } {
  if (news === 'early')
    return {
      subject: 'LiveDoc writes more than usual today',
      what: `LiveDoc has written more than ${millions(EARLY_WARNING_ROWS)} rows today. Nobody is stopped yet.`,
    };
  const at = news.lastIndexOf('-');
  const who = WHO[news.slice(0, at) as CappedGroup];
  if (news.endsWith('-payer'))
    return {
      subject: `${who.one} reached its ceiling for today`,
      what: `${who.one} has written as much as it may in a day. It writes no more until midnight UTC.`,
    };
  return {
    subject: `${who.all} write no more today`,
    what: `${who.all} have together reached a ceiling and write no more until midnight UTC.`,
  };
}

export function rowsNotice(
  news: RowsNews,
  counts: { all: number; guests: number },
): OperatorNotice {
  return {
    ...whatHappened(news),
    points: [
      `Written today: ${millions(counts.all)} rows, ${millions(counts.guests)} of them by guests.`,
      `Cloudflare asks 1 dollar for a million rows. A day stops at ${millions(GROUP_STOPS_AT_ROWS.account)}, your own writing apart.`,
      'Your own documents go on. Everybody can still open, export and delete.',
      'The ceilings are in apps/api/src/written-rows/ceilings.ts.',
    ],
  };
}

export async function tellOperatorOfRows(
  env: Env,
  news: RowsNews,
  counts: { all: number; guests: number },
  now: number,
): Promise<boolean> {
  // An error of its own line, so it also reaches Workers Issues where that is set up.
  if (news !== 'early') console.error(`[written-rows] ceiling-met news=${news} all=${counts.all}`);
  return tellOperator(env, rowsNotice(news, counts), now);
}
