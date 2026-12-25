import { describe, expect, it } from 'vitest';
import { sqliteD1 } from '../test-sqlite-d1';
import {
  deleteOldMailCounts,
  mailboxOf,
  takeMailAllowance,
  type MailAllowance,
  type MailLimit,
} from './mail-allowance';

// docs/specs/014-identity/transactional-email.md "Ceilings".

const NOON = Date.UTC(2026, 11, 3, 12, 20);
const ONE_O_CLOCK = Date.UTC(2026, 11, 3, 13);
const MIDNIGHT = Date.UTC(2026, 11, 4);
const NEW_YEAR = Date.UTC(2027, 0, 1);

const limit = (name: string, per: MailLimit['per'], most: number): MailLimit => ({
  name,
  per,
  most,
});

describe('takeMailAllowance', () => {
  it('admits mails until a limit is full, and says when it opens again', async () => {
    const { env } = sqliteD1();
    const limits = [limit('ann', 'hour', 2)];

    const answers: MailAllowance[] = [];
    for (let i = 0; i < 3; i++) answers.push(await takeMailAllowance(env, limits, NOON));

    expect(answers).toEqual([
      { ok: true },
      { ok: true },
      { ok: false, full: ['ann'], nextAt: ONE_O_CLOCK },
    ]);
    expect(await takeMailAllowance(env, limits, ONE_O_CLOCK)).toEqual({ ok: true });
  });

  it.each([
    ['hour', ONE_O_CLOCK],
    ['day', MIDNIGHT],
    ['month', NEW_YEAR],
  ] as const)('opens a full %s at its end in UTC', async (per, end) => {
    const { env } = sqliteD1();
    const limits = [limit('ann', per, 1)];
    await takeMailAllowance(env, limits, NOON);

    expect(await takeMailAllowance(env, limits, end - 1)).toMatchObject({ ok: false, nextAt: end });
    expect(await takeMailAllowance(env, limits, end)).toEqual({ ok: true });
  });

  it('takes nothing from the other limits when one is full', async () => {
    const { env } = sqliteD1();
    await takeMailAllowance(env, [limit('total', 'day', 1)], NOON);

    const refused = await takeMailAllowance(
      env,
      [limit('ann', 'hour', 1), limit('total', 'day', 1)],
      NOON,
    );

    expect(refused).toEqual({ ok: false, full: ['total'], nextAt: MIDNIGHT });
    expect(await takeMailAllowance(env, [limit('ann', 'hour', 1)], NOON)).toEqual({ ok: true });
  });

  it('waits for the last of several full limits', async () => {
    const { env } = sqliteD1();
    const limits = [limit('ann', 'hour', 1), limit('ann', 'day', 1)];
    await takeMailAllowance(env, limits, NOON);

    expect(await takeMailAllowance(env, limits, NOON)).toEqual({
      ok: false,
      full: ['ann', 'ann'],
      nextAt: MIDNIGHT,
    });
  });

  it('gives the last mail to one of two requests at the same moment', async () => {
    const { env } = sqliteD1();
    const limits = [limit('ann', 'hour', 3), limit('total', 'day', 1)];

    const answers = await Promise.all([
      takeMailAllowance(env, limits, NOON),
      takeMailAllowance(env, limits, NOON),
    ]);

    expect(answers.filter((answer) => answer.ok)).toHaveLength(1);
  });

  it('admits a mail that no limit counts', async () => {
    expect(await takeMailAllowance(sqliteD1().env, [], NOON)).toEqual({ ok: true });
  });

  it('stores no name in the clear', async () => {
    const { env, sql } = sqliteD1();

    await takeMailAllowance(env, [limit('mailbox:ann@example.com', 'day', 1)], NOON);

    expect(JSON.stringify(sql.prepare('SELECT * FROM mail_allowance').all())).not.toContain('ann');
  });

  it('refuses to go on when D1 cannot count', async () => {
    const { env, sql } = sqliteD1();
    sql.exec('DROP TABLE mail_allowance');

    await expect(takeMailAllowance(env, [limit('ann', 'hour', 1)], NOON)).rejects.toThrow();
  });
});

describe('mailboxOf', () => {
  it.each([
    [' Ann@Example.com ', 'ann@example.com'],
    ['ann+news@example.com', 'ann@example.com'],
    ['a.nn@example.com', 'a.nn@example.com'],
    ['a.n.n+news@gmail.com', 'ann@gmail.com'],
    ['ann@googlemail.com', 'ann@gmail.com'],
    ['+ann@example.com', '+ann@example.com'],
    ['not an address', 'not an address'],
  ])('reads %s as the mailbox %s', (address, mailbox) => {
    expect(mailboxOf(address)).toBe(mailbox);
  });
});

describe('deleteOldMailCounts', () => {
  it('forgets the windows that have ended', async () => {
    const { env, sql } = sqliteD1();
    await takeMailAllowance(env, [limit('ann', 'hour', 1), limit('ann', 'month', 1)], NOON);

    expect(await deleteOldMailCounts(env, MIDNIGHT)).toBe(1);

    expect(sql.prepare('SELECT ends_at FROM mail_allowance').all()).toEqual([
      { ends_at: NEW_YEAR },
    ]);
  });
});
