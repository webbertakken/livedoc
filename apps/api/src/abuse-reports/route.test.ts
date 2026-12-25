import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ABUSE_REPORT_LIMITS } from '@livedoc/api-schema';
import { listItems } from '../db';
import { seedAbuseBoard, seedBugTracker } from '../bug-reports/test-bug-tracker';
import { makeTestRouteContext } from '../routes/test-route-context';
import { withTestDocumentRooms } from '../test-document-room';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import type { Env } from '../types';
import { handleAbuseReports } from './route';

// docs/specs/016-platform/abuse-reports.md "Filing": POST /api/abuse-reports, one test per row of the outcome table,
// and every refusal of step 3.

const GUEST = '0f8fad5b-d9cb-469f-a165-70867728950e';
const OTHER = 'b7c9e1d2-0000-4000-8000-000000000000';
const EXPLANATION = 'This page publishes my home address and phone number.';

let db: SqliteD1;
let limiterKeys: string[];

const allowAll = {
  limit: async ({ key }: { key: string }) => {
    limiterKeys.push(key);
    return { success: true };
  },
};

beforeEach(() => {
  db = sqliteD1();
  seedBugTracker(db);
  seedAbuseBoard(db);
  limiterKeys = [];
  // The reported document: the guest's own, a text document with one tab; another's, shared by a view link.
  db.sql.exec(`
    INSERT INTO documents (id, owner_id, name, shareable, saved_at, created_at) VALUES ('doc_1', '${GUEST}', 'Quarterly notes', 0, 1, 1);
    INSERT INTO documents (id, owner_id, name, shareable, saved_at, created_at) VALUES ('doc_2', 'acct_other', 'Their notes', 0, 1, 1);
    INSERT INTO tabs (id, name, data, updated_at) VALUES ('tab-1', 'Notes', '{"kind":"diagram","elements":[]}', 1);
    INSERT INTO document_tabs (document_id, tab_id, order_index, added_at) VALUES ('doc_1', 'tab-1', 0, 1);
    INSERT INTO share_links (code, document_id, role, level, tab_id, created_at) VALUES ('VIEW2', 'doc_2', 'view', 'view', NULL, 1);
  `);
  Object.assign(db.env, {
    ABUSE_REPORT_DOCUMENT_ID: 'abuse',
    ABUSE_REPORT_TAB_ID: 'abuse-board',
    ABUSE_REPORT_RATE_LIMITER: allowAll,
    APP_BASE_URL: 'https://docs.nu',
    EMAIL_OUTBOX: undefined,
  } satisfies Partial<Env>);
});

const report = (extra: Record<string, unknown> = {}) => ({
  documentId: 'doc_1',
  reason: 'privacy',
  explanation: EXPLANATION,
  name: 'Ada Lovelace',
  email: 'ada@example.com',
  goodFaith: true,
  ...extra,
});

async function post(
  body: unknown,
  opts: {
    headers?: Record<string, string>;
    rawBody?: string;
    method?: string;
    path?: string;
    verifiedAccountId?: string;
  } = {},
) {
  const pending: Promise<unknown>[] = [];
  withTestDocumentRooms(db.env, undefined, (p) => void pending.push(p));
  const headers = { 'CF-Connecting-IP': '203.0.113.9', 'X-Owner-Id': GUEST, ...opts.headers };
  const ctx = makeTestRouteContext(opts.method ?? 'POST', opts.path ?? '/api/abuse-reports', {
    env: db.env,
    // Whom the access gate resolves: the account, else the guest the request names.
    owner: opts.verifiedAccountId ?? (headers['X-Owner-Id'] || null),
    ...(opts.rawBody !== undefined
      ? { rawBody: opts.rawBody }
      : body === undefined
        ? {}
        : { body }),
    headers,
    ...(opts.verifiedAccountId ? { verifiedAccountId: opts.verifiedAccountId } : {}),
    waitUntil: (p) => void pending.push(p),
  });
  const res = await handleAbuseReports(ctx);
  await Promise.all(pending);
  const text = await res.text();
  return {
    status: res.status,
    headers: res.headers,
    body: text ? (JSON.parse(text) as unknown) : null,
  };
}

const cards = () => listItems(db.env, 'abuse');
const storedRows = () =>
  db.sql.prepare('SELECT owner_id, notifier_kind, reason, filing FROM abuse_reports').all() as {
    owner_id: string | null;
    notifier_kind: string;
    reason: string;
    filing: string;
  }[];
const outbox = () =>
  db.sql.prepare('SELECT to_address, subject, text FROM email_outbox').all() as {
    to_address: string;
    subject: string;
    text: string;
  }[];

describe('POST /api/abuse-reports', () => {
  it('files an Abuse Report card on its own board and answers its reference', async () => {
    const res = await post(report({ tabId: 'tab-1', selection: { from: 4, to: 19 } }));
    expect(res).toMatchObject({ status: 201, body: { reference: 'AR-1', emailed: false } });
    const [card] = await cards();
    expect(card?.fields).toMatchObject({
      title: 'Privacy or personal data: Quarterly notes',
      status: 'received',
      'f-reason': 'Privacy or personal data',
      'f-loc': 'https://docs.nu/document/doc_1#t=tab-1',
      'f-mail': 'ada@example.com',
    });
    // The board's type lacks the other fields: they follow the explanation under their labels.
    expect(card?.fields['description']).toMatch(
      new RegExp(`^${EXPLANATION}\n\nTab:\ntab-1\n\nSelection:\ncharacters 4–19\n`),
    );
    expect(await listItems(db.env, 'tracker')).toEqual([]);
  });

  it('links a shared document with the share code the notifier opened it by', async () => {
    const res = await post(report({ documentId: 'doc_2' }), {
      headers: { 'X-Share-Code': 'VIEW2' },
    });
    expect(res.status).toBe(201);
    expect((await cards())[0]?.fields['f-loc']).toBe('https://docs.nu/document/doc_2?s=VIEW2');
  });

  it('names the account, never a notifier the body claims', async () => {
    db.sql.exec(`UPDATE documents SET owner_id = 'acct_ann' WHERE id = 'doc_1'`);
    await post(report({ identity: { kind: 'guest', id: 'g' } }), { verifiedAccountId: 'acct_ann' });
    expect((await cards())[0]?.fields['description']).toContain('Identity:\nAccount `acct_ann`');
  });

  it('takes a child sexual abuse material report without a name or email', async () => {
    const res = await post(report({ reason: 'child-abuse', name: undefined, email: undefined }));
    expect(res).toMatchObject({ status: 201, body: { reference: 'AR-1', emailed: false } });
    expect((await cards())[0]?.fields['f-mail']).toBe('Anonymous (child sexual abuse material)');
  });

  it('sends the receipt by email where the deployment sends email (Art. 16(4))', async () => {
    Object.assign(db.env, { EMAIL_OUTBOX: '1' });
    const res = await post(report());
    expect(res).toMatchObject({ status: 201, body: { reference: 'AR-1', emailed: true } });
    expect(outbox()).toEqual([
      expect.objectContaining({
        to_address: 'ada@example.com',
        subject: 'We received your report',
      }),
    ]);
    expect(outbox()[0]?.text).toContain('Reference: AR-1');
    expect(outbox()[0]?.text).not.toContain(EXPLANATION);
  });

  it('sends no email without an address', async () => {
    Object.assign(db.env, { EMAIL_OUTBOX: '1' });
    const res = await post(report({ reason: 'child-abuse', email: undefined }));
    expect(res).toMatchObject({ status: 201, body: { emailed: false } });
    expect(outbox()).toEqual([]);
  });

  it('sends one address three receipts a day, whoever types it, and files every report', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.UTC(2026, 11, 10, 12) });
    Object.assign(db.env, { EMAIL_OUTBOX: '1' });
    const answers = [];
    for (const email of ['ada@x.test', 'Ada@x.test', 'ada+1@x.test', 'ada+2@x.test'])
      answers.push(await post(report({ email })));
    vi.useRealTimers();
    expect(answers.map((a) => a.status)).toEqual([201, 201, 201, 201]);
    expect(answers.map((a) => (a.body as { emailed: boolean }).emailed)).toEqual([
      true,
      true,
      true,
      false,
    ]);
    expect(outbox()).toHaveLength(3);
  });

  it('files the report though the receipt fails to send', async () => {
    Object.assign(db.env, { EMAIL_OUTBOX: '1' });
    db.sql.exec('DROP TABLE email_outbox');
    const res = await post(report());
    expect(res).toMatchObject({ status: 201, body: { reference: 'AR-1', emailed: false } });
  });

  it('stores the report when the board cannot take it, and says so', async () => {
    Object.assign(db.env, { ABUSE_REPORT_TAB_ID: 'gone', EMAIL_OUTBOX: '1' });
    const res = await post(report());
    expect(res).toMatchObject({ status: 202, body: { stored: true, emailed: true } });
    const [row] = storedRows();
    expect(row).toMatchObject({ owner_id: GUEST, notifier_kind: 'guest', reason: 'board_missing' });
    expect(JSON.parse(row!.filing)).toMatchObject({ documentId: 'doc_1', reason: 'privacy' });
    expect(outbox()[0]?.text).toContain('Your report is saved and will be reviewed.');
  });

  it('answers 503 when the board refuses and the store fails too', async () => {
    Object.assign(db.env, { ABUSE_REPORT_TAB_ID: 'gone' });
    db.sql.exec('DROP TABLE abuse_reports');
    expect(await post(report())).toMatchObject({
      status: 503,
      body: { error: 'abuse_reports_unavailable' },
    });
  });

  it.each([
    ['without the document id', { ABUSE_REPORT_DOCUMENT_ID: undefined }],
    ['without the tab id', { ABUSE_REPORT_TAB_ID: '' }],
  ])('answers 404 not_enabled %s, storing nothing (self-hosting)', async (_label, vars) => {
    Object.assign(db.env, vars);
    expect(await post(report())).toMatchObject({ status: 404, body: { error: 'not_enabled' } });
    expect(storedRows()).toEqual([]);
  });

  it('answers 404 document_not_found for a missing document and one the notifier cannot see alike', async () => {
    const missing = await post(report({ documentId: 'nope' }));
    const unseen = await post(report({ documentId: 'doc_2' }));
    expect(missing).toMatchObject({ status: 404, body: { error: 'document_not_found' } });
    expect(unseen).toEqual(missing);
    expect(await cards()).toEqual([]);
  });

  it('answers 404 document_not_found for a tab the document does not hold', async () => {
    expect(await post(report({ tabId: 'board' }))).toMatchObject({
      status: 404,
      body: { error: 'document_not_found' },
    });
  });

  it('answers 404 document_not_found for a trashed document', async () => {
    db.sql.exec(`UPDATE documents SET trashed_at = 5 WHERE id = 'doc_1'`);
    expect((await post(report())).status).toBe(404);
  });

  it.each([
    ['malformed JSON', { rawBody: '{nope' }, 'not_an_object'],
    ['no statement', { body: report({ goodFaith: false }) }, 'statement_missing'],
    ['a short explanation', { body: report({ explanation: 'bad' }) }, 'explanation_too_short'],
    ['no email', { body: report({ email: undefined }) }, 'email_missing'],
    ['an unknown reason', { body: report({ reason: 'spam' }) }, 'reason_invalid'],
  ])('refuses %s with 400', async (_label, input, problem) => {
    const res = await post(
      'body' in input ? input.body : null,
      'rawBody' in input ? { rawBody: input.rawBody } : {},
    );
    expect(res).toMatchObject({ status: 400, body: { error: 'invalid_abuse_report', problem } });
  });

  it('refuses a body over 64 KB with 413', async () => {
    const res = await post(null, {
      rawBody: JSON.stringify(report({ explanation: 'y'.repeat(ABUSE_REPORT_LIMITS.bodyBytes) })),
    });
    expect(res).toMatchObject({ status: 413, body: { error: 'payload_too_large' } });
  });

  it('refuses any method but POST, and any other path', async () => {
    expect((await post(undefined, { method: 'GET' })).status).toBe(405);
    expect((await post(null, { path: '/api/abuse-reports/other' })).status).toBe(404);
  });

  it('asks the binding per network and per notifier (D668)', async () => {
    await post(report());
    expect(limiterKeys).toEqual(['abuse-ip:203.0.113.0/24', `abuse-owner:${GUEST}`]);
  });

  it('asks only per network for an anonymous notifier', async () => {
    await post(report({ documentId: 'doc_2' }), {
      headers: { 'X-Owner-Id': '', 'X-Share-Code': 'VIEW2' },
    });
    expect(limiterKeys).toEqual(['abuse-ip:203.0.113.0/24']);
  });

  it.each([
    ['the network', 'abuse-ip:'],
    ['the notifier', 'abuse-owner:'],
  ])('answers 429 with Retry-After 60 over the limit for %s', async (_label, prefix) => {
    Object.assign(db.env, {
      ABUSE_REPORT_RATE_LIMITER: {
        limit: async ({ key }: { key: string }) => ({ success: !key.startsWith(prefix) }),
      },
    } satisfies Partial<Env>);
    const res = await post(report());
    expect(res).toMatchObject({ status: 429, body: { error: 'rate_limited' } });
    expect(res.headers.get('Retry-After')).toBe('60');
    expect(await cards()).toEqual([]);
  });

  it('files with no limiter binding, logged', async () => {
    const info = vi.spyOn(console, 'info');
    Object.assign(db.env, { ABUSE_REPORT_RATE_LIMITER: undefined });
    expect((await post(report())).status).toBe(201);
    expect(info).toHaveBeenCalledWith('[abuse-reports] rate.unlimited');
    info.mockRestore();
  });

  it('never logs the explanation, the name or the email', async () => {
    const lines: unknown[] = [];
    const spies = (['info', 'warn', 'error'] as const).map((level) =>
      vi.spyOn(console, level).mockImplementation((...args) => void lines.push(args)),
    );
    Object.assign(db.env, { EMAIL_OUTBOX: '1' });
    await post(report());
    Object.assign(db.env, { ABUSE_REPORT_TAB_ID: 'gone' });
    await post(report());
    spies.forEach((s) => s.mockRestore());
    const logged = JSON.stringify(lines);
    expect(logged).toContain('[abuse-reports] report.filed');
    expect(logged).toContain('[abuse-reports] report.stored');
    for (const secret of [EXPLANATION, 'Ada Lovelace', 'ada@example.com'])
      expect(logged).not.toContain(secret);
  });

  it('keeps another notifier’s guest id out of the card', async () => {
    await post(report({ documentId: 'doc_2' }), {
      headers: { 'X-Owner-Id': OTHER, 'X-Share-Code': 'VIEW2' },
    });
    expect((await cards())[0]?.fields['description']).toContain(`Guest \`${OTHER}\``);
  });
});

// docs/specs/016-platform/abuse-reports.md "A report without a name"
describe('a report of child sexual abuse material without a name and an email', () => {
  const ACCOUNT = 'user_ann';
  const unnamed = (extra: Record<string, unknown> = {}) =>
    report({ reason: 'child-abuse', name: undefined, email: undefined, ...extra });
  const senders = [
    ['an account', { verifiedAccountId: ACCOUNT }],
    ['a guest', {}],
  ] as const;
  const logged = () =>
    JSON.stringify(
      [console.info, console.warn, console.error, console.log].flatMap(
        (log) => vi.mocked(log).mock.calls,
      ),
    );
  const namesNobody = (text: string) => {
    expect(text).not.toContain(ACCOUNT);
    expect(text).not.toContain(GUEST);
  };

  beforeEach(() => {
    for (const level of ['info', 'warn', 'error', 'log'] as const)
      vi.spyOn(console, level).mockImplementation(() => {});
    db.sql.exec("UPDATE documents SET owner_id = 'acct_other' WHERE id = 'doc_1'");
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each(senders)(
    'holds nothing that leads to %s: card, log and limiter',
    async (_who, sender) => {
      const res = await post(unnamed({ documentId: 'doc_2' }), {
        ...sender,
        headers: { 'X-Share-Code': 'VIEW2', Cookie: 'better-auth.session_token=abc' },
      });
      expect(res.status).toBe(201);
      const [card] = await cards();
      expect(card?.fields['f-loc']).toBe('https://docs.nu/document/doc_2?s=VIEW2');
      expect(card?.fields['description']).toContain('Identity:\nAnonymous');
      namesNobody(JSON.stringify(card));
      namesNobody(logged());
      expect(limiterKeys).toEqual(['abuse-ip:203.0.113.0/24']);
    },
  );

  it.each(senders)('stores nothing that leads to %s', async (_who, sender) => {
    db.sql.exec("DELETE FROM documents WHERE id = 'abuse'");
    expect((await post(unnamed({ documentId: 'doc_2' }), sender)).status).toBe(202);
    const [row] = storedRows();
    expect(row).toMatchObject({ owner_id: null, notifier_kind: 'anonymous' });
    namesNobody(JSON.stringify(row));
  });

  // Whoever may open it is known by the credentials the report leaves out.
  it('is taken whether or not its sender shows a right to the document, and answers alike', async () => {
    const there = await post(unnamed());
    const gone = await post(unnamed({ documentId: 'doc_nowhere' }));
    expect([there.status, gone.status]).toEqual([201, 201]);
    expect((await cards()).map((card) => card.fields['title'])).toEqual([
      'Child sexual abuse material: Quarterly notes',
      'Child sexual abuse material: Document not found',
    ]);
  });

  it.each([{ name: 'Ann' }, { email: 'ann@example.com' }])(
    'keeps the identity with %o',
    async (given) => {
      await post(unnamed({ documentId: 'doc_2', ...given }), {
        headers: { 'X-Share-Code': 'VIEW2' },
      });
      expect((await cards())[0]?.fields['description']).toContain(`Identity:\nGuest \`${GUEST}\``);
    },
  );
});
