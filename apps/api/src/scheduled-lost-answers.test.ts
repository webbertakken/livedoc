import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from './index';
import { loseAnswers } from './test-lost-answers';
import { sqliteD1 } from './test-sqlite-d1';
import type { Env } from './types';

// The scheduled runs while D1 loses answers (docs/specs/015-api/api.md "A write that is the same twice asks once
// more", "A read asks once more"): one lost answer is mended and only warned of, an outage still reaches the error log.

const NOW = Date.UTC(2026, 11, 29, 19, 41);
const EVERY_MINUTE = '* * * * *';
const EVERY_DAY = '0 3 * * *';

let errors: string[];
let warnings: string[];

async function run(env: Env, cron: string): Promise<void> {
  const pending: Promise<unknown>[] = [];
  await worker.scheduled({ cron, scheduledTime: NOW, noRetry() {} }, env, {
    waitUntil: (work: Promise<unknown>) => pending.push(work),
  } as unknown as ExecutionContext);
  await Promise.all(pending);
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  errors = [];
  warnings = [];
  for (const level of ['info', 'log'] as const)
    vi.spyOn(console, level).mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation((...said) => void warnings.push(said.join(' ')));
  vi.spyOn(console, 'error').mockImplementation((...said) => void errors.push(said.join(' ')));
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const MENDED =
  '[ask-once-more] kind=d1-write retryable=true overloaded=false retried=true outcome=ok error="D1_ERROR: Network connection lost."';

describe('the every-minute run', () => {
  it('sweeps the room tickets though the answer was lost, and logs no error', async () => {
    const { env, sql } = sqliteD1();
    const add = sql.prepare(
      "INSERT INTO ws_tickets (ticket, document_id, role, expires_at) VALUES (?, 'd1', 'edit', ?)",
    );
    add.run('ended', NOW - 1);
    add.run('live', NOW + 1000);
    const { asked } = loseAnswers(env, /DELETE FROM ws_tickets/);

    await run(env, EVERY_MINUTE);

    expect(asked).toHaveLength(2);
    expect(sql.prepare('SELECT ticket FROM ws_tickets').all()).toEqual([{ ticket: 'live' }]);
    expect(warnings.filter((line) => line.startsWith('[ask-once-more]'))).toEqual([MENDED]);
    expect(errors).toEqual([]);
  });

  it('logs the error when D1 stays away', async () => {
    const { env } = sqliteD1();
    const { asked } = loseAnswers(env, /DELETE FROM ws_tickets/, { times: Infinity });

    await run(env, EVERY_MINUTE);

    expect(asked).toHaveLength(2);
    expect(errors).toEqual([
      expect.stringContaining('outcome=failed error="D1_ERROR: Network connection lost."'),
      expect.stringContaining('ws_tickets sweep failed'),
    ]);
  });

  it.each([
    ['the stored summary', /INSERT INTO telemetry_summary/],
    ['the ceilings', /UPDATE kept_limits/],
    ['a read', /^\s*SELECT/],
  ])('goes on when the answer to %s is lost', async (_, statement) => {
    const { env } = sqliteD1({ TELEMETRY_ENABLED: 'true' });
    const { asked } = loseAnswers(env, statement);

    await run(env, EVERY_MINUTE);

    expect(asked.length).toBe(new Set(asked).size * 2);
    expect(asked).not.toEqual([]);
    expect(errors).toEqual([]);
  });
});

describe('the daily run', () => {
  // Every table a fixed moment empties; a new one is added to `scheduleSweep` and here.
  const SWEPT = [
    'event_counts',
    'ai_daily_usage',
    'mail_allowance',
    'pdf_reader_tries',
    'guest_networks',
    'database_sizes',
    'identity_sessions',
    'email_outbox',
    'timeline_events',
    'document_opens',
    'bug_report_windows',
    'notify_email_claims',
    'text_document_notice_sends',
    'workbench_tickets',
  ];

  it.each(SWEPT)('sweeps %s though the answer was lost', async (table) => {
    const { env } = sqliteD1();
    const { asked } = loseAnswers(env, new RegExp(`DELETE FROM ${table}\\b`));

    await run(env, EVERY_DAY);

    expect(asked).toHaveLength(2);
    expect(warnings).toContain(MENDED);
    expect(errors).toEqual([]);
  });

  it('reads once more where an answer was lost', async () => {
    const { env } = sqliteD1();
    const { asked } = loseAnswers(env, /^\s*(?:SELECT|WITH)/);

    await run(env, EVERY_DAY);

    expect(asked.length).toBe(new Set(asked).size * 2);
    expect(errors).toEqual([]);
  });
});
