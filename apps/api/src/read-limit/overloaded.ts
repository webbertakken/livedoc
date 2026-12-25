// The database refused a request for being overloaded (docs/specs/016-platform/read-limit.md "Webber hears of it").
import type { Env } from '../types';
import { tellOperatorOnceADay } from '../worker-issues/operator-notice-once';

export function tellOfOverload(env: Env, now: number): Promise<void> {
  return tellOperatorOnceADay(
    env,
    'database-overloaded',
    {
      subject: 'LiveDoc’s database was overloaded',
      what: 'The database refused a request because too many were waiting for it.',
      points: [
        'While it lasts, nobody can sign in, open or save.',
        'The slowest queries are in the Cloudflare dashboard, under D1, docs-nu, Metrics.',
        'This is told once a day at most.',
      ],
    },
    now,
  );
}
