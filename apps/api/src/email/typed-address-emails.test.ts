import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetSessionKeyCache } from '../auth/session-token';
import worker from '../index';
import { sqliteD1 } from '../test-sqlite-d1';
import type { Env } from '../types';
import { runTeamInviteSweep } from './team-invite-reminders';

// docs/specs/014-identity/transactional-email.md "Ceilings", through the front door: real sign-ins, real teams, a real
// D1 with every migration, and the outbox in place of a mailer.
const ORIGIN = 'https://docs.test';
const DAY = 24 * 60 * 60 * 1000;
// Far from the end of an hour, a day and a month, where the counts start again.
const NOW = Date.UTC(2026, 11, 10, 2, 5);
const PER_SENDER_HOUR = 40;
const PER_MAILBOX_DAY = 3;

let env: Env;
let sql: ReturnType<typeof sqliteD1>['sql'];
let background: Promise<unknown>[] = [];
const ctx = {
  waitUntil: (promise: Promise<unknown>) => void background.push(promise),
  passThroughOnException: () => {},
} as unknown as ExecutionContext;

function start(vars: Partial<Env> = {}) {
  ({ env, sql } = sqliteD1({
    BETTER_AUTH_SECRET: 's'.repeat(40),
    APP_BASE_URL: ORIGIN,
    EMAIL_OUTBOX: '1',
    ...vars,
  }));
}

function call(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (init.body) headers.set('Content-Type', 'application/json');
  headers.set('Origin', ORIGIN);
  return worker.fetch(new Request(`${ORIGIN}${path}`, { ...init, headers }), env, ctx);
}

const post = (path: string, body: unknown, token?: string) =>
  call(path, {
    method: 'POST',
    body: JSON.stringify(body),
    ...(token ? { headers: { Authorization: `Bearer ${token}` } } : {}),
  });

type Mail = { subject: string; html: string };

async function mailsTo(address?: string): Promise<Mail[]> {
  while (background.length > 0) await Promise.all(background.splice(0));
  const all = 'SELECT subject, html FROM email_outbox';
  return (
    address
      ? sql.prepare(`${all} WHERE to_address = ? ORDER BY rowid`).all(address)
      : sql.prepare(`${all} ORDER BY rowid`).all()
  ) as Mail[];
}

const invitations = async (address?: string) =>
  (await mailsTo(address)).filter((m) => m.html.includes('/join/decline?token='));

const askForCode = (email: string) =>
  post('/api/auth/email-otp/send-verification-otp', { email, type: 'sign-in' });

// Signs in with a code read from the outbox: a new session each time, for the same account.
async function signIn(email: string): Promise<string> {
  await askForCode(email);
  return enterCode(email);
}

async function enterCode(email: string): Promise<string> {
  const code = (await mailsTo(email))
    .map((m) => /^(\S+) is your LiveDoc code/.exec(m.subject)?.[1])
    .findLast(Boolean);
  const res = await post('/api/auth/sign-in/email-otp', { email, otp: code, name: 'Ada' });
  const cookie = res.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ');
  const answer = await call('/api/auth/token', { headers: { Cookie: cookie } });
  return (await answer.json<{ token: string }>()).token;
}

// A token carries the second it was made in: a second later it is another one.
async function signInLater(email: string): Promise<string> {
  vi.setSystemTime(Date.now() + 1000);
  return signIn(email);
}

async function makeTeam(token: string, id: string, name = 'Design'): Promise<void> {
  expect((await post('/api/teams', { id, name }, token)).status).toBe(201);
}

type Invited = { status: number; memberId: string; invitationEmail: string };

async function invite(token: string, teamId: string, email: string): Promise<Invited> {
  const res = await post(`/api/teams/${teamId}/members`, { email }, token);
  const body = await res.json<{ member: { id: string }; invitationEmail: string }>();
  return { status: res.status, memberId: body.member?.id, invitationEmail: body.invitationEmail };
}

const removeMember = (token: string, teamId: string, memberId: string) =>
  call(`/api/teams/${teamId}/members/${memberId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  background = [];
  start();
  for (const level of ['info', 'warn', 'error', 'log'] as const)
    vi.spyOn(console, level).mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  resetSessionKeyCache();
  vi.restoreAllMocks();
});

describe('invitations one account sends', () => {
  it('stop at the hourly ceiling, while every invitation stands and says no email went out', async () => {
    const ada = await signIn('ada@a.test');
    await makeTeam(ada, 't');

    const answers: Invited[] = [];
    for (let i = 0; i < PER_SENDER_HOUR + 10; i++)
      answers.push(await invite(ada, 't', `stranger${i}@b.test`));

    expect(await invitations()).toHaveLength(PER_SENDER_HOUR);
    expect(answers.every((a) => a.status === 201)).toBe(true);
    expect(answers.map((a) => a.invitationEmail)).toEqual([
      ...Array(PER_SENDER_HOUR).fill('sending'),
      ...Array(10).fill('held'),
    ]);
    const grace = await signIn(`stranger${PER_SENDER_HOUR + 5}@b.test`);
    const found = await call('/api/teams/invites', {
      headers: { Authorization: `Bearer ${grace}` },
    });
    expect((await found.json<{ invites: unknown[] }>()).invites).toHaveLength(1);
  });

  it('reach a team of thirty invited in one go', async () => {
    const ada = await signIn('ada@a.test');
    await makeTeam(ada, 't');

    const answers = await Promise.all(
      Array.from({ length: 30 }, (_, i) => invite(ada, 't', `colleague${i}@b.test`)),
    );

    expect(answers.every((a) => a.invitationEmail === 'sending')).toBe(true);
    expect(await invitations()).toHaveLength(30);
  });

  it('share one ceiling over every session and every team of the account', async () => {
    const [first, second] = [await signIn('ada@a.test'), await signInLater('ada@a.test')];
    expect(first).not.toBe(second);
    await makeTeam(first, 't1');
    await makeTeam(second, 't2');

    for (let i = 0; i < 25; i++) {
      await invite(first, 't1', `one${i}@b.test`);
      await invite(second, 't2', `two${i}@b.test`);
    }

    expect(await invitations()).toHaveLength(PER_SENDER_HOUR);
  });

  it('give the last email of the hour to one of two requests at the same moment', async () => {
    const ada = await signIn('ada@a.test');
    await makeTeam(ada, 't');
    for (let i = 0; i < PER_SENDER_HOUR - 1; i++) await invite(ada, 't', `stranger${i}@b.test`);

    const last = await Promise.all([
      invite(ada, 't', 'left@b.test'),
      invite(ada, 't', 'right@b.test'),
    ]);

    expect(last.map((a) => a.invitationEmail).toSorted()).toEqual(['held', 'sending']);
    expect(await invitations()).toHaveLength(PER_SENDER_HOUR);
  });
});

describe('invitations one mailbox gets', () => {
  it('stop at the daily ceiling however often it is removed and invited again', async () => {
    const ada = await signIn('ada@a.test');
    await makeTeam(ada, 't');

    for (let i = 0; i < 10; i++) {
      const { memberId } = await invite(ada, 't', 'one@b.test');
      expect((await removeMember(ada, 't', memberId)).status).toBe(204);
    }

    expect(await invitations('one@b.test')).toHaveLength(PER_MAILBOX_DAY);
  });

  it('count together over senders and over spellings of the same mailbox', async () => {
    const ada = await signIn('ada@a.test');
    const bob = await signIn('bob@a.test');
    await makeTeam(ada, 't1');
    await makeTeam(bob, 't2');

    const answers = [
      await invite(ada, 't1', 'one@gmail.com'),
      await invite(ada, 't1', 'one+sale@gmail.com'),
      await invite(bob, 't2', 'O.n.e@googlemail.com'),
      await invite(bob, 't2', 'one+again@gmail.com'),
    ];

    expect(answers.map((a) => a.invitationEmail)).toEqual([
      'sending',
      'sending',
      'sending',
      'held',
    ]);
  });

  it('answer the same whether or not the address has an account', async () => {
    await signIn('member@b.test');
    const ada = await signIn('ada@a.test');
    await makeTeam(ada, 't');

    for (const address of ['member@b.test', 'nobody@b.test']) {
      const said: string[] = [];
      for (let i = 0; i < PER_MAILBOX_DAY + 1; i++) {
        const { memberId, invitationEmail } = await invite(ada, 't', address);
        said.push(invitationEmail);
        await removeMember(ada, 't', memberId);
      }
      expect(said).toEqual(['sending', 'sending', 'sending', 'held']);
    }
  });

  it('count the reminders, and skip one over the ceiling', async () => {
    const ada = await signIn('ada@a.test');
    for (let i = 0; i < 5; i++) {
      await makeTeam(ada, `t${i}`);
      await invite(ada, `t${i}`, 'one@b.test');
    }
    expect(await invitations('one@b.test')).toHaveLength(PER_MAILBOX_DAY);

    const nextDay = NOW + DAY + 60_000;
    vi.setSystemTime(nextDay);
    expect(await runTeamInviteSweep(env, nextDay)).toMatchObject({ sent: 3, held: 2, failed: 0 });
    expect(await runTeamInviteSweep(env, nextDay)).toMatchObject({ sent: 0, held: 0, failed: 0 });

    expect(await invitations('one@b.test')).toHaveLength(2 * PER_MAILBOX_DAY);
  });
});

// The two routes that write to a teammate, asked about one who never answered the invite
// (docs/specs/014-identity/transactional-email.md "Before they accept").
describe('a member who has not accepted', () => {
  // The team's name, the document's, and everything Ada says hold this word.
  const WORD = 'parcel';

  async function inviteOne() {
    const ada = await signIn('ada@a.test');
    await makeTeam(ada, 't', `The ${WORD} team`);
    const { memberId } = await invite(ada, 't', 'one@b.test');
    sql
      .prepare(
        `INSERT INTO documents (id, owner_id, team_id, name, saved_at, created_at)
         SELECT 'doc-1', id, 't', 'Your ${WORD}', ${NOW}, ${NOW} FROM identity_users WHERE email = 'ada@a.test'`,
      )
      .run();
    const notify = {
      action: (i: number) =>
        post(
          '/api/teams/t/notify-action',
          {
            assigneeMemberId: memberId,
            documentId: 'doc-1',
            actionName: `Claim ${WORD} ${i}`,
            description: `Your ${WORD} is held`,
          },
          ada,
        ),
      mention: (i: number) =>
        post(
          '/api/teams/t/notify-mention',
          { documentId: 'doc-1', commentText: `${WORD} ${i}`, mentions: [{ memberId }] },
          ada,
        ),
    };
    return { ada, memberId, notify };
  }

  it.each(['action', 'mention'] as const)(
    'gets one email a day from a sender without a word of theirs: %s',
    async (kind) => {
      const { notify } = await inviteOne();

      for (let i = 0; i < 6; i++) expect((await notify[kind](i)).status).toBe(202);

      const [, ...told] = await mailsTo('one@b.test');
      expect(told.map((m) => m.subject)).toEqual(['Something is waiting for you on LiveDoc']);
      expect(told[0]!.html).not.toMatch(new RegExp(`${WORD}|Ada`));
    },
  );

  it.each(['action', 'mention'] as const)(
    'gets it under the ceiling the invitations count against: %s',
    async (kind) => {
      const { ada, notify } = await inviteOne();
      for (const id of ['t2', 't3']) {
        await makeTeam(ada, id);
        await invite(ada, id, 'one@b.test');
      }

      await notify[kind](0);

      expect(await mailsTo('one@b.test')).toHaveLength(PER_MAILBOX_DAY);
    },
  );

  async function joinedOne() {
    const { memberId, notify } = await inviteOne();
    const one = await signIn('one@b.test');
    const bearer = { headers: { Authorization: `Bearer ${one}` } };
    await call('/api/teams/invites', bearer);
    await call(`/api/teams/t/members/${memberId}/accept`, { method: 'POST', ...bearer });
    return notify;
  }

  it('gets no more than a tenth of what everybody shares, once they have accepted', async () => {
    const notify = await joinedOne();

    for (let i = 0; i < 45; i++) await notify.action(i);

    const subjects = (await mailsTo('one@b.test')).map((m) => m.subject);
    const counted = subjects.filter((s) => !/ invited to | is your LiveDoc code$/.test(s));
    expect(counted).toHaveLength(35);
    await signIn('new@c.test');
    expect((await mailsTo('new@c.test')).map((m) => m.subject)).toContain('Welcome to LiveDoc');
  });

  it('gets the words once they have accepted', async () => {
    const notify = await joinedOne();

    await notify.action(1);
    await notify.mention(1);

    const subjects = (await mailsTo('one@b.test')).map((m) => m.subject);
    expect(subjects.some((s) => s.endsWith('assigned you an action'))).toBe(true);
    expect(subjects.some((s) => s.includes(`mentioned you in Your ${WORD}`))).toBe(true);
  });
});

describe('the ceilings of the deployment', () => {
  it('hold invitations and leave a sign-in code its room', async () => {
    start({ EMAIL_DAILY_LIMIT: '20' });
    const ada = await signIn('ada@a.test');
    await makeTeam(ada, 't');

    for (let i = 0; i < 12; i++) await invite(ada, 't', `stranger${i}@b.test`);

    expect(await invitations()).toHaveLength(4);
    expect(await signInLater('ada@a.test')).toBeTruthy();
  });

  it('hold every best-effort email, whoever it goes to, and still no code of an account', async () => {
    start();
    const people = Array.from({ length: 6 }, (_, i) => `new${i}@c.test`);
    for (const person of people) await askForCode(person);
    env.EMAIL_DAILY_LIMIT = '5';

    for (const person of people) expect(await enterCode(person)).toBeTruthy();
    expect(await signInLater(people[0]!)).toBeTruthy();

    const welcomes = (await mailsTo()).filter((m) => m.subject === 'Welcome to LiveDoc');
    expect(welcomes).toHaveLength(1);
  });
});

describe('a team name in an invitation', () => {
  it.each(['Pay at evil.example/pay', 'https://evil.example', 'Prize: www.evil.example now'])(
    'is left out when it holds an address: %s',
    async (name) => {
      const ada = await signIn('ada@a.test');
      await makeTeam(ada, 't', name);
      await invite(ada, 't', 'one@b.test');

      const [mail] = await invitations('one@b.test');
      expect(mail!.subject).toBe('You’ve been invited to a team on LiveDoc');
      expect(mail!.html).not.toMatch(/evil/);
    },
  );
});
