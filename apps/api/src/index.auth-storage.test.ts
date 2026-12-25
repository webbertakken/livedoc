import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from './index';
import { AUTH_BODY_MAX_BYTES, EMAIL_ADDRESS_MAX, RETURN_ADDRESS_MAX } from './auth/auth-doors';
import { USER_AGENT_MAX } from './auth/identity-hooks';
import { sqliteD1, type SqliteD1 } from './test-sqlite-d1';

// Sign-in keeps nothing whose size the visitor chose (docs/specs/014-identity/auth-and-guest-access.md "What sign-in
// accepts"), asked of the whole worker, with better-auth's own handler behind it.

const ORIGIN = 'https://docs.test';
const LONG = 'x'.repeat(1_900_000);

let db: SqliteD1;
beforeEach(() => {
  for (const level of ['info', 'warn', 'log', 'error'] as const)
    vi.spyOn(console, level).mockImplementation(() => {});
  db = sqliteD1({
    BETTER_AUTH_SECRET: 's'.repeat(40),
    APP_BASE_URL: ORIGIN,
    EMAIL_OUTBOX: '1',
    GOOGLE_AUTH_CLIENT_ID: '123-abc.apps.googleusercontent.com',
    GOOGLE_AUTH_CLIENT_SECRET: 'g-secret',
  });
});
afterEach(() => vi.restoreAllMocks());

type Init = { body?: unknown; headers?: Record<string, string>; method?: string };

async function auth(
  path: string,
  { body, headers, method = 'POST' }: Init = {},
): Promise<Response> {
  const pending: Promise<unknown>[] = [];
  const response = await worker.fetch(
    new Request(`${ORIGIN}/api/auth${path}`, {
      method,
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json', ...headers },
      ...(body === undefined
        ? {}
        : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
    }),
    db.env,
    {
      waitUntil: (work: Promise<unknown>) => void pending.push(work),
    } as unknown as ExecutionContext,
  );
  await Promise.all(pending);
  return response;
}

const rows = (table: string) =>
  Number(db.sql.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get()!.n);
const cookiesOf = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(';')[0])
    .join('; ');

async function signIn(headers: Record<string, string> = {}): Promise<{ Cookie: string }> {
  const email = 'ada@example.com';
  await auth('/email-otp/send-verification-otp', { body: { email, type: 'sign-in' } });
  const mail = db.sql.prepare('SELECT subject FROM email_outbox ORDER BY id DESC LIMIT 1').get()!;
  const otp = String(mail.subject).split(' ')[0]!;
  const response = await auth('/sign-in/email-otp', { body: { email, otp }, headers });
  expect(response.status).toBe(200);
  return { Cookie: cookiesOf(response) };
}

describe('a Google sign-in that is only begun', () => {
  const begin = (more: Record<string, unknown> = {}) =>
    auth('/sign-in/social', { body: { provider: 'google', callbackURL: '/explorer', ...more } });

  it('leaves nothing in the database: its state is in the browser’s own cookie', async () => {
    const response = await begin();
    expect(response.status).toBe(200);
    expect(rows('identity_verifications')).toBe(0);
    expect(cookiesOf(response)).toContain('livedoc.oauth_state=');
  });

  it('refuses a long body and leaves nothing of it', async () => {
    for (const more of [{ additionalData: { x: LONG } }, { callbackURL: `/${LONG}` }])
      expect((await begin(more)).status).toBe(413);
    expect(rows('identity_verifications')).toBe(0);
  });

  it('takes no field the app does not send', async () => {
    const plain = cookiesOf(await begin());
    const more = cookiesOf(await begin({ additionalData: { x: 'y'.repeat(2_000) } }));
    expect(Math.abs(more.length - plain.length)).toBeLessThan(16);
  });

  it('fits a browser’s cookie with the longest addresses to come back to, and signs in past them', async () => {
    const address = `/${'a'.repeat(RETURN_ADDRESS_MAX - 1)}`;
    const longest = await begin({
      callbackURL: address,
      newUserCallbackURL: address,
      errorCallbackURL: address,
    });
    for (const cookie of longest.headers.getSetCookie()) expect(cookie.length).toBeLessThan(4_096);
    expect((await begin({ callbackURL: `${address}a` })).status).toBe(200);
  });
});

describe('a body the app would never send', () => {
  it('is refused, and named in the log by its field alone', async () => {
    const warn = vi.mocked(console.warn);
    const social = { provider: 'google', callbackURL: '/explorer' };
    for (const body of [
      '{',
      '[]',
      'null',
      { ...social, callbackURL: 7 },
      { ...social, disableRedirect: 'no' },
    ])
      expect((await auth('/sign-in/social', { body })).status).toBe(400);
    expect(warn.mock.calls.map(([line]) => String(line))).toEqual(
      ['not_json', 'not_json', 'not_json', 'field_callbackURL', 'field_disableRedirect'].map(
        (reason) => `[auth] body_refused route=/sign-in/social reason=${reason}`,
      ),
    );
    expect(
      (await auth('/sign-in/social', { body: { ...social, disableRedirect: true } })).status,
    ).toBe(200);
  });
});

describe('a body that says nothing of its length', () => {
  it('is counted as it comes, and let go of past the most', async () => {
    let pulled = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulled += 1_024;
        controller.enqueue(new Uint8Array(1_024).fill(0x20));
      },
    });
    const response = await worker.fetch(
      new Request(`${ORIGIN}/api/auth/sign-in/social`, {
        method: 'POST',
        headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
        body,
        duplex: 'half',
      } as RequestInit),
      db.env,
    );
    expect(response.status).toBe(413);
    expect(pulled).toBeLessThan(4 * AUTH_BODY_MAX_BYTES);
  });
});

describe('a code by email', () => {
  it('goes to no address longer than a mailbox can have, and leaves no row', async () => {
    const email = `${'a'.repeat(EMAIL_ADDRESS_MAX)}@example.com`;
    const send = await auth('/email-otp/send-verification-otp', {
      body: { email, type: 'sign-in' },
    });
    expect(send.status).toBe(400);
    expect(rows('identity_verifications')).toBe(0);
    expect(rows('email_outbox')).toBe(0);
  });
});

describe('somebody signed in', () => {
  it('has a name and a picture as the product shows them, and nothing longer', async () => {
    const headers = await signIn();
    const picture = 'https://lh3.googleusercontent.com/a/ada';
    const refused = [
      { image: LONG },
      { image: 'data:image/png;base64,AAAA' },
      { name: 'x'.repeat(200) },
      { name: 7 },
    ];
    for (const body of refused)
      expect((await auth('/update-user', { body, headers })).status).toBeGreaterThanOrEqual(400);
    expect(
      (await auth('/update-user', { body: { name: 'Ada', image: picture }, headers })).status,
    ).toBe(200);
    expect({ ...db.sql.prepare('SELECT name, image FROM identity_users').get() }).toEqual({
      name: 'Ada',
      image: picture,
    });
    expect((await auth('/update-user', { body: { image: null }, headers })).status).toBe(200);
    expect(db.sql.prepare('SELECT image FROM identity_users').get()!.image).toBeNull();
  });

  it('is remembered by a browser’s name cut to a fixed length', async () => {
    await signIn({ 'User-Agent': 'u'.repeat(10_000) });
    const session = db.sql.prepare('SELECT userAgent FROM identity_sessions').get()!;
    expect(String(session.userAgent)).toHaveLength(USER_AGENT_MAX);
  });

  it('still lists, ends and leaves their sessions', async () => {
    const headers = await signIn();
    for (const path of ['/get-session', '/token', '/list-sessions', '/list-accounts'])
      expect((await auth(path, { method: 'GET', headers })).status).toBe(200);
    expect((await auth('/revoke-other-sessions', { headers })).status).toBe(200);
    expect((await auth('/sign-out', { headers })).status).toBe(200);
    expect(rows('identity_sessions')).toBe(0);
  });
});

describe('a path of better-auth the app does not use', () => {
  it('answers as if it were not there', async () => {
    const headers = await signIn();
    for (const path of [
      '/change-email',
      '/delete-user',
      '/update-session',
      '/request-password-reset',
      '/refresh-token',
    ])
      expect((await auth(path, { body: {}, headers })).status).toBe(404);
    for (const path of ['/account-info', '/jwks', '/delete-user/callback'])
      expect((await auth(path, { method: 'GET', headers })).status).toBe(404);
    expect((await auth('/get-session', { body: {}, headers })).status).toBe(404);
  });
});
