import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from './index';
import { sqliteD1 } from './test-sqlite-d1';
import type { Env } from './types';

// How often a sign-in code may be asked for and guessed, through the whole front door (docs/specs/014-identity/
// auth-and-guest-access.md "How often a code may be asked for", "The chance to guess a code").

const ORIGIN = 'https://docs.test';
const NOON = Date.UTC(2026, 11, 3, 12, 20);
const ONE_O_CLOCK = Date.UTC(2026, 11, 3, 13);
const HOUR = 3_600_000;

let env: Env;
let sql: ReturnType<typeof sqliteD1>['sql'];
let background: Promise<unknown>[];

const executionCtx = {
  waitUntil: (promise: Promise<unknown>) => void background.push(promise),
  passThroughOnException: () => {},
} as unknown as ExecutionContext;

type Caller = { network?: string; cookie?: string; origin?: string };

function post(path: string, body: unknown, caller: Caller = {}): Promise<Response> {
  const headers = new Headers({
    'Content-Type': 'application/json',
    Origin: caller.origin ?? ORIGIN,
    'CF-Connecting-IP': caller.network ?? '192.0.2.1',
  });
  if (caller.cookie) headers.set('Cookie', caller.cookie);
  return worker.fetch(
    new Request(`${ORIGIN}/api/auth${path}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    }),
    env,
    executionCtx,
  );
}

const askForCode = (email: string, caller?: Caller, type = 'sign-in') =>
  post('/email-otp/send-verification-otp', { email, type }, caller);

const signIn = (email: string, otp: string, caller?: Caller) =>
  post('/sign-in/email-otp', { email, otp, name: 'Ann' }, caller);

async function mailsTo(email: string): Promise<number> {
  await Promise.all(background);
  const row = sql
    .prepare(`SELECT COUNT(*) AS n FROM email_outbox WHERE to_address = ? AND subject LIKE '%code'`)
    .get(email) as { n: number };
  return row.n;
}

// The code as the person reads it, dash and all.
function lastCodeTo(email: string): string {
  const row = sql
    .prepare(
      `SELECT subject FROM email_outbox WHERE to_address = ? AND subject LIKE '%code' ORDER BY id DESC`,
    )
    .get(email) as { subject: string };
  return row.subject.split(' ')[0]!;
}

const cookieOf = (res: Response) =>
  res.headers
    .getSetCookie()
    .map((cookie) => cookie.split(';')[0])
    .join('; ');

// Every way into the mailbox at once: each network asks until it is refused.
async function askFromEverywhere(email: string, networks = 6): Promise<void> {
  for (let n = 1; n <= networks; n++) {
    let status = 200;
    for (let i = 0; i < 20 && status === 200; i++) {
      status = (await askForCode(email, { network: `198.51.${n}.1` })).status;
    }
  }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOON });
  background = [];
  ({ env, sql } = sqliteD1({
    BETTER_AUTH_SECRET: 's'.repeat(40),
    APP_BASE_URL: ORIGIN,
    EMAIL_OUTBOX: '1',
  }));
  for (const level of ['info', 'warn', 'log', 'error'] as const) {
    vi.spyOn(console, level).mockImplementation(() => {});
  }
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('a mailbox that strangers ask codes for', () => {
  it('gets at most a handful an hour, from however many networks', async () => {
    await askFromEverywhere('ann@example.com');

    expect(await mailsTo('ann@example.com')).toBe(6);
  });

  it('gets at most twelve a day', async () => {
    for (let hour = 0; hour < 4; hour++) {
      vi.setSystemTime(NOON + hour * HOUR);
      await askFromEverywhere('ann@example.com');
    }

    expect(await mailsTo('ann@example.com')).toBe(12);
  });

  it('is one mailbox under every tag', async () => {
    for (let i = 0; i < 10; i++) await askForCode(`ann+${i}@example.com`);

    const { n } = sql.prepare('SELECT COUNT(*) AS n FROM email_outbox').get() as { n: number };
    expect(n).toBe(4);
  });

  it('gives the last code to one of two requests at the same moment', async () => {
    for (let i = 0; i < 4; i++) await askForCode('ann@example.com');
    await askForCode('ann@example.com', { network: '198.51.100.1' });

    const answers = await Promise.all([
      askForCode('ann@example.com', { network: '198.51.100.1' }),
      askForCode('ann@example.com', { network: '203.0.113.1' }),
    ]);

    expect(answers.map((res) => res.status).sort()).toEqual([200, 429]);
    expect(await mailsTo('ann@example.com')).toBe(6);
  });

  it('is told when the next code can be asked for', async () => {
    await askFromEverywhere('ann@example.com');

    const res = await askForCode('ann@example.com');

    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe(String(40 * 60));
    expect(await res.json()).toMatchObject({ code: 'CODES_USED_UP', nextAt: ONE_O_CLOCK });
    vi.setSystemTime(ONE_O_CLOCK);
    expect((await askForCode('ann@example.com')).status).toBe(200);
  });
});

describe('a person whose mailbox somebody else asks codes for', () => {
  it('signs in with the last code sent, whoever asked for it', async () => {
    await askFromEverywhere('ann@example.com');

    const res = await signIn('ann@example.com', lastCodeTo('ann@example.com'), {
      network: '203.0.113.1',
    });

    expect(res.status).toBe(200);
  });

  it('still gets a code when one network has asked all it may', async () => {
    for (let i = 0; i < 20; i++) await askForCode('ann@example.com');

    const res = await askForCode('ann@example.com', { network: '203.0.113.1' });

    expect(res.status).toBe(200);
  });

  it('still gets a code in a browser that is signed in', async () => {
    await askForCode('ann@example.com');
    const signedIn = cookieOf(await signIn('ann@example.com', lastCodeTo('ann@example.com')));
    const session = signedIn.split('; ').filter((cookie) => cookie.includes('session_token'));
    expect(session).toHaveLength(1);
    await askFromEverywhere('ann@example.com');

    const res = await askForCode('ann@example.com', { cookie: session[0]! });

    expect(res.status).toBe(200);
    expect((await signIn('ann@example.com', lastCodeTo('ann@example.com'))).status).toBe(200);
  });

  it('still gets a code in a browser that signed in with one before', async () => {
    await askForCode('ann@example.com');
    const signedIn = cookieOf(await signIn('ann@example.com', lastCodeTo('ann@example.com')));
    const known = signedIn.split('; ').filter((cookie) => !cookie.includes('session'));
    expect(known).toHaveLength(1);
    expect(known[0]).not.toContain('ann');
    await askFromEverywhere('ann@example.com');

    expect((await askForCode('ann@example.com', { cookie: known[0]! })).status).toBe(200);
    // It speaks for her address alone, and only while it lasts.
    await askFromEverywhere('bob@example.com');
    expect((await askForCode('bob@example.com', { cookie: known[0]! })).status).toBe(429);
    vi.setSystemTime(NOON + 366 * 24 * HOUR);
    await askFromEverywhere('ann@example.com');
    expect((await askForCode('ann@example.com', { cookie: known[0]! })).status).toBe(429);
  });

  it('has a ceiling in that browser too', async () => {
    await askForCode('ann@example.com');
    const cookie = cookieOf(await signIn('ann@example.com', lastCodeTo('ann@example.com')));

    const statuses: number[] = [];
    for (let i = 0; i < 7; i++) {
      statuses.push((await askForCode('ann@example.com', { cookie })).status);
    }

    expect(statuses).toEqual([200, 200, 200, 200, 200, 200, 429]);
  });
});

describe('a code', () => {
  it('has forty bits, and is read in either case, with or without its dash', async () => {
    await askForCode('ann@example.com');
    const code = lastCodeTo('ann@example.com');
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);

    const res = await signIn('ann@example.com', ` ${code.toLowerCase().replace('-', '')} `);

    expect(res.status).toBe(200);
  });

  it('is spent by three wrong tries', async () => {
    await askForCode('ann@example.com');
    for (let i = 0; i < 3; i++) await signIn('ann@example.com', 'AAAA-AAAA');

    expect((await signIn('ann@example.com', lastCodeTo('ann@example.com'))).status).not.toBe(200);
  });

  it('of six digits that waited when codes became longer still signs in', async () => {
    const { pkceChallenge } = await import('@livedoc/api-schema');
    // The row as the six-digit release wrote it: the base64url SHA-256 of the digits, and the tries so far.
    sql
      .prepare(
        `INSERT INTO identity_verifications (id, identifier, value, expiresAt, createdAt, updatedAt)
         VALUES ('v1', 'sign-in-otp-ann@example.com', ?, ?, ?, ?)`,
      )
      .run(
        `${await pkceChallenge('123456')}:0`,
        new Date(NOON + 60_000).toISOString(),
        new Date(NOON).toISOString(),
        new Date(NOON).toISOString(),
      );

    expect((await signIn('ann@example.com', '123456')).status).toBe(200);
  });
});

describe('the day the codes for new addresses run out', () => {
  // 200 a day, 50 of them for one network.
  async function useUpNewcomers(): Promise<void> {
    for (let i = 0; i < 200; i++) {
      await askForCode(`new-${i}@example.com`, { network: `198.51.${100 + Math.floor(i / 50)}.1` });
    }
  }

  it('sends an address without an account nothing, and answers one with an account alike', async () => {
    await askForCode('ann@example.com');
    await signIn('ann@example.com', lastCodeTo('ann@example.com'));
    vi.setSystemTime(NOON + 24 * HOUR);
    await useUpNewcomers();

    const known = await askForCode('ann@example.com');
    const unknown = await askForCode('bob@example.com');

    expect([known.status, unknown.status]).toEqual([200, 200]);
    const answer = await known.json();
    expect(answer).toEqual({
      success: true,
      newAddressesFrom: Date.UTC(2026, 11, 5),
    });
    expect(await unknown.json()).toEqual(answer);
    expect(await mailsTo('ann@example.com')).toBe(2);
    expect(await mailsTo('bob@example.com')).toBe(0);
  });

  it('takes more than one network', async () => {
    for (let i = 0; i < 60; i++) await askForCode(`new-${i}@example.com`);

    await askForCode('bob@example.com', { network: '203.0.113.1' });

    expect(await mailsTo('new-59@example.com')).toBe(0);
    expect(await mailsTo('bob@example.com')).toBe(1);
  });
});

describe('asking for a code', () => {
  it('answers alike whether the address has an account', async () => {
    await askForCode('ann@example.com');
    await signIn('ann@example.com', lastCodeTo('ann@example.com'));
    const answers: unknown[] = [];
    for (const email of ['ann@example.com', 'bob@example.com']) {
      vi.setSystemTime(Date.now() + HOUR);
      for (let i = 0; i < 5; i++) {
        const res = await askForCode(email);
        answers.push([email, i, res.status, res.ok ? await res.json() : 'refused']);
      }
    }

    const withoutAddress = answers.map((answer) => (answer as unknown[]).slice(1));
    expect(withoutAddress.slice(0, 5)).toEqual(withoutAddress.slice(5));
  });

  it.each(['email-verification', 'forget-password', 'change-email'])(
    'offers no code to %s, which only an account would be sent',
    async (type) => {
      await askForCode('ann@example.com');
      await signIn('ann@example.com', lastCodeTo('ann@example.com'));

      expect((await askForCode('ann@example.com', {}, type)).status).toBe(404);
      expect((await askForCode('bob@example.com', {}, type)).status).toBe(404);
      expect(await mailsTo('ann@example.com')).toBe(1);
    },
  );

  it('from a page of another site takes nothing from the mailbox', async () => {
    for (let i = 0; i < 10; i++) {
      const res = await askForCode('ann@example.com', { origin: 'https://elsewhere.test' });
      expect(res.status).toBe(403);
    }

    expect((await askForCode('ann@example.com')).status).toBe(200);
  });

  it('sends nothing when D1 cannot count', async () => {
    sql.exec('DROP TABLE mail_allowance');

    const res = await askForCode('ann@example.com');

    expect(res.status).toBeGreaterThanOrEqual(500);
    expect(await mailsTo('ann@example.com')).toBe(0);
  });
});
