import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetHeldBack, HELD_LONG_MS } from './read-limit/held-back';
import { forgetReadCosts, TIME_UNITS_MAX, UNIT_MS } from './read-limit/read-limit';
import { forgetNotices } from './worker-issues/operator-notice-once';
import { ledgerBinding, testLedger } from './worker-issues/test-ledger';
import { sendEmail } from './email/client';
import worker from './index';
import { sqliteD1 } from './test-sqlite-d1';
import type { Env } from './types';

vi.mock('./email/client', async (original) => ({
  ...(await original<typeof import('./email/client')>()),
  emailEnabled: () => true,
  sendEmail: vi.fn(async () => ({ sent: true })),
}));

// What a network may read in a minute, on the whole worker (docs/specs/016-platform/read-limit.md).
const LIMIT = 100;
const NOW = Date.UTC(2026, 8, 25, 15, 30);
const HOME = '203.0.113.7';
const OVERLOADED = 'D1_ERROR: D1 DB is overloaded. Too many requests queued.';
const ELSEWHERE = '198.51.100.9';

let env: Env;
let taken: Map<string, number>;
let asked: number;
/** How long the database says it worked for each statement. */
let worksMs: number;
let refuses: boolean;
let background: Promise<unknown>[];

const limiter = (name: string, limit = LIMIT) => ({
  limit: async ({ key }: { key: string }) => {
    const units = (taken.get(`${name} ${key}`) ?? 0) + 1;
    taken.set(`${name} ${key}`, units);
    return { success: units <= limit };
  },
});

const units = (key: string, name = 'read') => taken.get(`${name} ${key}`) ?? 0;

async function get(path: string, ip: string | null = HOME, headers: Record<string, string> = {}) {
  const answer = await worker.fetch(
    new Request(`https://docs.test/api${path}`, {
      headers: { 'X-Owner-Id': 'guest-1', ...(ip && { 'CF-Connecting-IP': ip }), ...headers },
    }),
    env,
    { waitUntil: (work: Promise<unknown>) => background.push(work) } as unknown as ExecutionContext,
  );
  await Promise.all(background);
  return answer;
}

async function statuses(times: number, ask: (i: number) => Promise<Response>): Promise<string> {
  const counts = new Map<number, number>();
  for (let i = 0; i < times; i++) {
    const { status } = await ask(i);
    counts.set(status, (counts.get(status) ?? 0) + 1);
  }
  return [...counts].map(([status, n]) => `${n} x ${status}`).join(', ');
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  for (const level of ['info', 'log', 'warn', 'error'] as const)
    vi.spyOn(console, level).mockImplementation(() => {});
  vi.mocked(sendEmail).mockClear();
  forgetReadCosts();
  forgetHeldBack();
  forgetNotices();
  taken = new Map();
  asked = 0;
  worksMs = 0.2;
  refuses = false;
  background = [];
  const { sql, env: base } = sqliteD1({ BUG_REPORT_DOCUMENT_ID: 'tracker' });
  sql.exec(`INSERT INTO documents (id, owner_id, name, saved_at, created_at) VALUES ('tracker', 'user_w', 'Bugs', 1, 1);
    INSERT INTO email_lifecycle (owner_id, email, created_at) VALUES ('user_w', 'operator@docs.test', 1)`);
  const working = <T extends D1Result | D1Result[]>(answer: T): T => {
    for (const one of [answer].flat()) one.meta = { ...one.meta, duration: worksMs };
    return answer;
  };
  const prepare = base.DB.prepare.bind(base.DB);
  base.DB.prepare = (query: string) => {
    const wrap = (statement: D1PreparedStatement): D1PreparedStatement =>
      new Proxy(statement, {
        get(target, key) {
          if (key === 'bind') return (...values: unknown[]) => wrap(target.bind(...values));
          if (key === 'all')
            return async () => {
              asked += 1;
              if (refuses) throw new Error(OVERLOADED);
              return working(await target.all());
            };
          if (key === 'first' && refuses) return () => Promise.reject(new Error(OVERLOADED));
          const value: unknown = Reflect.get(target, key, target);
          return value;
        },
      });
    return wrap(prepare(query));
  };
  env = base;
  env.READ_RATE_LIMITER = limiter('read');
  env.PICTURE_READ_RATE_LIMITER = limiter('picture');
  env.WORKER_ISSUES_LEDGER = ledgerBinding(testLedger().ledger);
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('the limit on reads', () => {
  it('holds one network and not another, whatever guest id it brings', async () => {
    const newGuest = (ip: string) => (i: number) => get('/folders', ip, { 'X-Owner-Id': `g${i}` });

    expect(await statuses(LIMIT + 20, newGuest(HOME))).toBe('100 x 200, 20 x 429');
    const before = asked;
    expect(await statuses(5, newGuest(HOME))).toBe('5 x 429');
    expect(asked).toBe(before);
    expect(await statuses(LIMIT, newGuest(ELSEWHERE))).toBe('100 x 200');
  });

  it('says when to come back', async () => {
    await statuses(LIMIT, () => get('/folders'));

    const refused = await get('/folders');

    expect(refused.headers.get('Retry-After')).toBe('60');
    expect(await refused.json()).toEqual({ error: 'rate_limited' });
  });

  it('counts an IPv6 network by its wide prefix', async () => {
    const address = (i: number) => `2001:db8:1:42${(i % 256).toString(16).padStart(2, '0')}::${i}`;

    expect(await statuses(LIMIT + 1, (i) => get('/folders', address(i)))).toBe(
      '100 x 200, 1 x 429',
    );
  });

  it('counts a read that asks for nobody, and a sign-in check', async () => {
    await get('/telemetry/summary');
    await get('/participants/someone');
    await get('/auth/get-session');

    expect(units('page:203.0.113.0/24')).toBe(3);
  });

  it('takes more for a read that the database works on for long', async () => {
    worksMs = 5 * UNIT_MS;

    await get('/folders');

    expect(units('page:203.0.113.0/24')).toBe(1 + 5);
    // 6 units each, so 16 reads fit in 100 and not a hundred.
    expect(await statuses(30, () => get('/folders'))).toBe('15 x 200, 15 x 429');
  });

  it('takes what a route took last before the next one runs', async () => {
    worksMs = 5 * UNIT_MS;
    await get('/folders');
    taken.clear();
    asked = 0;

    const all = await Promise.all(Array.from({ length: 60 }, () => get('/folders')));

    expect(all.filter(({ status }) => status === 200).length).toBeLessThanOrEqual(LIMIT / 6);
    expect(asked).toBeLessThanOrEqual(LIMIT / 6);
  });

  it('takes no more than its most for one read', async () => {
    worksMs = 10_000;

    await get('/folders');

    expect(units('page:203.0.113.0/24')).toBe(1 + TIME_UNITS_MAX);
  });

  it('counts stored files and tokens apart from pages', async () => {
    await get('/images/some-image');
    await get('/documents/some-document/thumbnail');
    await get('/folders', HOME, { Authorization: `Bearer livedoc_${'a'.repeat(40)}` });

    expect(units('picture:203.0.113.0/24', 'picture')).toBe(2);
    expect(units('token:203.0.113.0/24')).toBe(1);
    expect(units('page:203.0.113.0/24')).toBe(0);
  });

  it('leaves a token that our own workers bring to its own limit', async () => {
    await get('/folders', null, { Authorization: `Bearer livedoc_${'a'.repeat(40)}` });

    expect(taken.size).toBe(0);
  });

  it('holds nobody on a host without it, or while it fails', async () => {
    env.READ_RATE_LIMITER = undefined;
    expect(await statuses(LIMIT + 5, () => get('/folders'))).toBe('105 x 200');

    env.READ_RATE_LIMITER = { limit: () => Promise.reject(new Error('down')) };
    expect(await statuses(3, () => get('/folders'))).toBe('3 x 200');
  });
});

describe('what the operator hears', () => {
  const subjects = () => vi.mocked(sendEmail).mock.calls.map(([, mail]) => mail.subject);

  it('is told once that the database was overloaded', async () => {
    // The operator's address is remembered from a time the database answered.
    await env
      .WORKER_ISSUES_LEDGER!.get({} as DurableObjectId)
      .rememberOperator('operator@docs.test', NOW);
    refuses = true;

    const answers = await statuses(5, () => get('/folders'));

    expect(answers).toBe('5 x 503');
    expect(subjects()).toEqual(['LiveDoc’s database was overloaded']);
  });

  it('is told once of a network that is refused for ten minutes on end', async () => {
    await statuses(LIMIT, () => get('/folders'));
    for (let ms = 0; ms < HELD_LONG_MS; ms += 30_000) {
      vi.setSystemTime(NOW + ms);
      await get('/folders');
    }
    expect(subjects()).toEqual([]);

    for (let ms = HELD_LONG_MS; ms < 4 * HELD_LONG_MS; ms += 30_000) {
      vi.setSystemTime(NOW + ms);
      await get('/folders');
    }

    expect(subjects()).toEqual(['LiveDoc keeps refusing one address']);
  });

  it('hears nothing of a network that stops in between', async () => {
    await statuses(LIMIT, () => get('/folders'));
    for (let i = 0; i < 30; i++) {
      vi.setSystemTime(NOW + i * 3 * 60_000);
      await get('/folders');
    }

    expect(subjects()).toEqual([]);
  });
});
