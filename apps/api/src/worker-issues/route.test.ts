import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listItems } from '../db';
import { listDueBugReports } from '../db/bug-reports';
import { seedBugTracker } from '../bug-reports/test-bug-tracker';
import { runBugReportRefile } from '../bug-reports/refile';
import { makeTestRouteContext } from '../routes/test-route-context';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import type { Env } from '../types';
import {
  WORKER_ISSUES_BODY_MAX_BYTES,
  WORKER_ISSUES_EMAILS_PER_HOUR,
  WORKER_ISSUES_HELD_MAX,
} from './constants';
import { refileHeldWorkerIssues } from './held-refile';
import type { WorkerIssuesLedger } from './ledger';
import { handleWorkerIssues } from './route';
import {
  realTimeDelivery,
  sampleDelivery,
  scanDelivery,
  untypedApiScanDelivery,
} from './test-delivery';
import { ledgerBinding, testLedger } from './test-ledger';

// docs/specs/016-platform/worker-issues.md: "The receiver" (every row of its outcome table), "Once only", "The issue
// card", "Filing, storing and holding", "The email" and "During an outage".

const SECRET = 'whsec-test-1';
const OPERATOR = 'webber@docs.nu';

let db: SqliteD1;
let ledger: WorkerIssuesLedger;
let sent: { to: string; subject: string; html: string }[];
let d1Down: boolean;
let ledgerDown: boolean;
let limited: { key: string }[];
let limiterAnswer: 'allow' | 'deny' | 'throw';

// D1 behind a switch: while it is down every query throws, as an outage's `D1_ERROR` does.
function switchableDb(real: D1Database): D1Database {
  return new Proxy(real, {
    get(target, prop) {
      const value = Reflect.get(target, prop, target) as unknown;
      if (typeof value !== 'function') return value;
      return (...args: unknown[]) => {
        if (d1Down) throw new Error('D1_ERROR: storage unavailable');
        return (value as (...a: unknown[]) => unknown).apply(target, args);
      };
    },
  });
}

beforeEach(() => {
  db = sqliteD1();
  seedBugTracker(db);
  db.sql
    .prepare(
      `INSERT INTO email_lifecycle (owner_id, email, created_at) VALUES ('acct_webber', ?, 1)`,
    )
    .run(OPERATOR);
  sent = [];
  d1Down = false;
  ledgerDown = false;
  limited = [];
  limiterAnswer = 'allow';
  ledger = testLedger().ledger;
  Object.assign(db.env, {
    DB: switchableDb(db.env.DB),
    WORKER_ISSUES_WEBHOOK_SECRET: SECRET,
    WORKER_ISSUES_LEDGER: ledgerBinding(ledger, { down: () => ledgerDown }),
    WORKER_ISSUES_RATE_LIMITER: {
      limit: async (input: { key: string }) => {
        limited.push(input);
        if (limiterAnswer === 'throw') throw new Error('limiter down');
        return { success: limiterAnswer === 'allow' };
      },
    },
    EMAIL: {
      send: async (message: Record<string, unknown>) => {
        sent.push(message as (typeof sent)[number]);
        return { messageId: 'm' };
      },
    },
    BUG_REPORT_DOCUMENT_ID: 'tracker',
    BUG_REPORT_TAB_ID: 'board',
    APP_BASE_URL: 'https://docs.nu',
  } satisfies Partial<Env>);
});

async function post(
  body: unknown,
  opts: {
    secret?: string | null;
    method?: string;
    rawBody?: string;
    headers?: Record<string, string>;
    path?: string;
  } = {},
) {
  const pending: Promise<unknown>[] = [];
  const secret = opts.secret === undefined ? SECRET : opts.secret;
  const ctx = makeTestRouteContext(opts.method ?? 'POST', opts.path ?? '/api/worker-issues', {
    env: db.env,
    owner: null,
    ...(opts.rawBody !== undefined
      ? { rawBody: opts.rawBody }
      : body === undefined
        ? {}
        : { body }),
    headers: {
      'CF-Connecting-IP': '198.51.100.7',
      ...(secret === null ? {} : { 'cf-webhook-auth': secret }),
      ...opts.headers,
    },
    waitUntil: (p) => void pending.push(p),
  });
  const res = await handleWorkerIssues(ctx);
  await Promise.all(pending);
  const text = await res.text();
  return {
    status: res.status,
    headers: res.headers,
    body: text ? (JSON.parse(text) as unknown) : null,
  };
}

const storedRows = () =>
  db.sql.prepare('SELECT reporter_kind, reason, title FROM bug_reports').all();
const cards = () => listItems(db.env, 'tracker');

describe('POST /api/worker-issues, the receiver', () => {
  it('files a first sight as an issue card and emails the operator once', async () => {
    expect(await post(sampleDelivery())).toEqual({
      status: 201,
      headers: expect.anything(),
      body: { outcome: 'filed', number: 1 },
    });
    const [card] = await cards();
    expect(card?.fields).toMatchObject({
      title: 'docs-nu-api: TypeError: boom',
      status: 'reported',
      labels: ['Worker Issue', 'docs-nu-api'],
      'f-rep': 'Workers Issues',
    });
    expect(card?.fields['description']).toContain('Worker: docs-nu-api\nTrigger: First sight');
    expect(card?.fields['description']).toContain('Stack:\nTypeError: boom');
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      to: OPERATOR,
      subject: 'New error in docs-nu-api: TypeError: boom',
    });
    expect(sent[0]?.html).toContain('#1 on the Bug Tracker');
  });

  it('files and emails a recurrence too', async () => {
    await post(sampleDelivery());
    const back = await post(
      sampleDelivery({ runId: 'run_2', trigger: 'recurrence_after_inactivity' }),
    );
    expect(back.body).toEqual({ outcome: 'filed', number: 2 });
    expect(sent.map((m) => m.subject)).toEqual([
      'New error in docs-nu-api: TypeError: boom',
      'Error back in docs-nu-api: TypeError: boom',
    ]);
  });

  // "What a delivery carries": the first real delivery, card 49 on docs.nu's Bug Tracker.
  it('files a real delivery under its worker, emails it once, and takes its retry as a repeat', async () => {
    expect((await post(realTimeDelivery())).body).toEqual({ outcome: 'filed', number: 1 });
    expect((await post({ ...realTimeDelivery(), ts: 1_795_543_499 })).body).toEqual({
      outcome: 'repeat',
    });
    const [card] = await cards();
    expect(card?.fields).toMatchObject({
      title: 'docs-nu-router: HttpServerError · HTTP 500',
      status: 'reported',
      labels: ['Worker Issue', 'docs-nu-router'],
    });
    expect(card?.fields['description']).toContain(
      'Worker: docs-nu-router\nType: Exception\nTrigger: First sight',
    );
    expect(sent.map((m) => m.subject)).toEqual([
      'New error in docs-nu-router: HttpServerError · HTTP 500',
    ]);
  });

  it('labels a security issue Security', async () => {
    await post(realTimeDelivery({ type: 'ISSUE_TYPE_SECURITY' }));
    const [card] = await cards();
    expect(card?.fields['labels']).toEqual(['Worker Issue', 'docs-nu-router', 'Security']);
  });

  it('files nothing and sends nothing for a repeated delivery', async () => {
    await post(sampleDelivery());
    expect(await post(sampleDelivery())).toMatchObject({
      status: 200,
      body: { outcome: 'repeat' },
    });
    expect(await cards()).toHaveLength(1);
    expect(sent).toHaveLength(1);
  });

  it('tells a resent notification without a run by its body', async () => {
    const noRun = (ts: number) => {
      const d = sampleDelivery({ ts });
      const { run: _run, ...data } = d.data;
      return { ...d, data };
    };
    await post(noRun(1));
    expect((await post(noRun(2))).body).toEqual({ outcome: 'repeat' });
    expect(await cards()).toHaveLength(1);
  });

  it('answers the destination test with nothing filed or sent', async () => {
    expect(await post({ text: 'Hello World! This is a test message.' })).toMatchObject({
      status: 200,
      body: { outcome: 'test' },
    });
    expect(await cards()).toEqual([]);
    expect(sent).toEqual([]);
  });

  it('stores a card the board cannot take, and the refile files it as a bug report', async () => {
    db.sql.exec(`UPDATE document SET item_types = '{"version":1,"types":[]}' WHERE id = 'tracker'`);
    expect(await post(sampleDelivery())).toMatchObject({
      status: 202,
      body: { outcome: 'stored' },
    });
    expect(storedRows()).toEqual([
      {
        reporter_kind: 'workers-issues',
        reason: 'type_missing',
        title: 'docs-nu-api: TypeError: boom',
      },
    ]);
    expect(sent[0]?.html).toContain('Waiting to be filed on the Bug Tracker');
  });
});

describe('POST /api/worker-issues, refused by name', () => {
  it('answers as an unknown route, whatever the method, when no secret is set', async () => {
    for (const secret of [undefined, '', '   ']) {
      db.env.WORKER_ISSUES_WEBHOOK_SECRET = secret;
      for (const method of ['POST', 'GET', 'PUT']) {
        const res = await post(method === 'GET' ? undefined : sampleDelivery(), { method });
        expect(res).toMatchObject({ status: 404, body: { error: 'not_found' } });
      }
    }
    expect(await cards()).toEqual([]);
    expect(storedRows()).toEqual([]);
    expect(sent).toEqual([]);
    expect(limited).toEqual([]);
    expect(ledger.claim('run:run_1', Date.now())).toBe('new');
  });

  it('answers an unknown route below it', async () => {
    expect(await post(sampleDelivery(), { path: '/api/worker-issues/x' })).toMatchObject({
      status: 404,
    });
  });

  it('refuses a wrong method', async () => {
    expect(await post(undefined, { method: 'GET' })).toMatchObject({
      status: 405,
      body: { error: 'method_not_allowed' },
    });
  });

  it('throttles per network, before the secret is checked', async () => {
    limiterAnswer = 'deny';
    const res = await post(sampleDelivery(), { secret: null });
    expect(res).toMatchObject({ status: 429, body: { error: 'rate_limited' } });
    expect(res.headers.get('Retry-After')).toBe('60');
    expect(limited).toEqual([{ key: 'worker-issues:198.51.100.0/24' }]);
  });

  it('lets a delivery through when the limiter fails or is absent', async () => {
    limiterAnswer = 'throw';
    expect((await post(sampleDelivery())).status).toBe(201);
    db.env.WORKER_ISSUES_RATE_LIMITER = undefined;
    expect((await post(sampleDelivery({ runId: 'run_2' }))).status).toBe(201);
  });

  it.each([
    ['unsigned', null],
    ['signed with the wrong secret', 'whsec-test-2'],
    ['signed with an empty secret', ''],
  ])('refuses a delivery %s, filing nothing', async (_label, secret) => {
    expect(await post(sampleDelivery(), { secret })).toMatchObject({
      status: 401,
      body: { error: 'unauthorized' },
    });
    expect(await cards()).toEqual([]);
  });

  it('refuses a body over the bound, declared or read', async () => {
    const big = JSON.stringify({ text: 'x'.repeat(WORKER_ISSUES_BODY_MAX_BYTES) });
    expect(
      await post(undefined, {
        rawBody: '{}',
        headers: { 'content-length': String(WORKER_ISSUES_BODY_MAX_BYTES + 1) },
      }),
    ).toMatchObject({ status: 413, body: { error: 'payload_too_large' } });
    expect(await post(undefined, { rawBody: big })).toMatchObject({
      status: 413,
      body: { error: 'payload_too_large' },
    });
  });

  it('refuses a body that is not JSON, without echoing it', async () => {
    expect(await post(undefined, { rawBody: '{"text": <script>' })).toEqual({
      status: 400,
      headers: expect.anything(),
      body: { error: 'invalid_json' },
    });
  });

  it.each([[[1, 2]], ['text'], [{ name: 'n' }]])('refuses %j as an unknown shape', async (body) => {
    expect(await post(body)).toEqual({
      status: 400,
      headers: expect.anything(),
      body: { error: 'unknown_shape' },
    });
  });
});

describe('POST /api/worker-issues, during an outage', () => {
  it('holds the card while D1 is down, still emails the remembered operator, and refiles it after', async () => {
    await post(sampleDelivery({ runId: 'run_warm' }));
    d1Down = true;
    expect(await post(sampleDelivery({ runId: 'run_down' }))).toMatchObject({
      status: 202,
      body: { outcome: 'held' },
    });
    expect(sent.map((m) => m.to)).toEqual([OPERATOR, OPERATOR]);
    expect(sent[1]?.html).toContain('Waiting to be filed on the Bug Tracker');
    expect((await post(sampleDelivery({ runId: 'run_down' }))).body).toEqual({ outcome: 'repeat' });

    d1Down = false;
    expect(await refileHeldWorkerIssues(db.env, Date.now())).toEqual({
      held: 1,
      filed: 1,
      stored: 0,
      kept: 0,
    });
    expect((await cards()).map((c) => c.fields['title'])).toEqual([
      'docs-nu-api: TypeError: boom',
      'docs-nu-api: TypeError: boom',
    ]);
    expect(await refileHeldWorkerIssues(db.env, Date.now())).toEqual({
      held: 0,
      filed: 0,
      stored: 0,
      kept: 0,
    });
  });

  it('keeps a held card held while D1 is still down at the refile', async () => {
    d1Down = true;
    await post(sampleDelivery());
    expect(await refileHeldWorkerIssues(db.env, 1)).toEqual({
      held: 1,
      filed: 0,
      stored: 0,
      kept: 1,
    });
    d1Down = false;
    expect(await refileHeldWorkerIssues(db.env, 2)).toEqual({
      held: 1,
      filed: 1,
      stored: 0,
      kept: 0,
    });
  });

  it('stores a held card the board still cannot take', async () => {
    d1Down = true;
    await post(sampleDelivery());
    d1Down = false;
    db.env.BUG_REPORT_DOCUMENT_ID = undefined;
    expect(await refileHeldWorkerIssues(db.env, 1)).toEqual({
      held: 1,
      filed: 0,
      stored: 1,
      kept: 0,
    });
    expect(storedRows()).toEqual([
      {
        reporter_kind: 'workers-issues',
        reason: 'unconfigured',
        title: 'docs-nu-api: TypeError: boom',
      },
    ]);
    db.env.BUG_REPORT_DOCUMENT_ID = 'tracker';
    expect(await runBugReportRefile(db.env, 2)).toEqual({ due: 1, filed: 1, stored: 0 });
    expect((await cards())[0]?.fields['labels']).toEqual(['Worker Issue', 'docs-nu-api']);
    expect(await listDueBugReports(db.env, 5)).toEqual([]);
  });

  it('sends no email during an outage before the operator was ever read', async () => {
    d1Down = true;
    expect((await post(sampleDelivery())).body).toEqual({ outcome: 'held' });
    expect(sent).toEqual([]);
  });

  it('files and emails unguarded when the ledger is down', async () => {
    ledgerDown = true;
    expect((await post(sampleDelivery())).status).toBe(201);
    expect((await post(sampleDelivery())).status).toBe(201);
    expect(await cards()).toHaveLength(2);
    expect(sent).toHaveLength(2);
  });

  it('answers 503 and gives the key back when the card can go nowhere', async () => {
    for (let i = 0; i < WORKER_ISSUES_HELD_MAX; i += 1)
      ledger.hold(`k${i}`, { trigger: 'unknown' }, i);
    d1Down = true;
    expect(await post(sampleDelivery())).toEqual({
      status: 503,
      headers: expect.anything(),
      body: { error: 'worker_issues_unavailable' },
    });
    expect(ledger.claim('run:run_1', Date.now())).toBe('new');
  });

  it('answers 503 when D1 and the ledger are both down', async () => {
    d1Down = true;
    ledgerDown = true;
    expect((await post(sampleDelivery())).status).toBe(503);
    expect(sent).toEqual([]);
  });
});

describe('POST /api/worker-issues, without a ledger', () => {
  it('files and emails, unguarded, on a host whose worker has no ledger binding', async () => {
    db.env.WORKER_ISSUES_LEDGER = undefined;
    expect((await post(sampleDelivery())).status).toBe(201);
    expect((await post(sampleDelivery())).status).toBe(201);
    expect(sent).toHaveLength(2);
    expect(await refileHeldWorkerIssues(db.env, 1)).toEqual({
      held: 0,
      filed: 0,
      stored: 0,
      kept: 0,
    });
  });

  it('refiles nothing while the ledger is down', async () => {
    ledgerDown = true;
    expect(await refileHeldWorkerIssues(db.env, 1)).toEqual({
      held: 0,
      filed: 0,
      stored: 0,
      kept: 0,
    });
  });
});

describe('POST /api/worker-issues, the email', () => {
  it('still files when the email fails to send', async () => {
    db.env.EMAIL = { send: () => Promise.reject(new Error('provider down')) };
    expect((await post(sampleDelivery())).body).toEqual({ outcome: 'filed', number: 1 });
  });

  it('sends the email before answering where there is no waitUntil', async () => {
    const ctx = makeTestRouteContext('POST', '/api/worker-issues', {
      env: db.env,
      owner: null,
      body: sampleDelivery(),
      headers: { 'cf-webhook-auth': SECRET },
    });
    expect((await handleWorkerIssues(ctx)).status).toBe(201);
    expect(sent).toHaveLength(1);
  });

  it('sends none without a Bug Tracker, whose card is stored as unconfigured', async () => {
    db.env.BUG_REPORT_DOCUMENT_ID = undefined;
    expect((await post(sampleDelivery())).body).toEqual({ outcome: 'stored' });
    expect(storedRows()).toMatchObject([{ reason: 'unconfigured' }]);
    expect(sent).toEqual([]);
  });

  it('sends none where email is off, and still files', async () => {
    db.env.EMAIL = undefined;
    expect((await post(sampleDelivery())).status).toBe(201);
    expect(sent).toEqual([]);
  });

  it('sends at most the hour share, filing every card', async () => {
    for (let i = 0; i <= WORKER_ISSUES_EMAILS_PER_HOUR; i += 1)
      await post(sampleDelivery({ runId: `run_${i}` }));
    expect(await cards()).toHaveLength(WORKER_ISSUES_EMAILS_PER_HOUR + 1);
    expect(sent).toHaveLength(WORKER_ISSUES_EMAILS_PER_HOUR);
  });

  it('never puts the stack in the email', async () => {
    await post(sampleDelivery());
    expect(sent[0]?.html).not.toContain('src/home/route.ts');
  });
});

// docs/specs/016-platform/worker-issues.md "Vulnerability scans": a probe answered 404 or static is a log line; the
// first answered one of a UTC day is the day's one digest card.
describe('POST /api/worker-issues, a scan alert', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('logs a scan the router or the live app answered, filing and sending nothing', async () => {
    const warn = vi.spyOn(console, 'warn');
    for (const service of ['docs-nu-router', 'docs-nu-live'])
      expect(await post(scanDelivery({ service, runId: `run_${service}` }))).toMatchObject({
        status: 200,
        body: { outcome: 'logged' },
      });
    expect(await cards()).toEqual([]);
    expect(storedRows()).toEqual([]);
    expect(sent).toEqual([]);
    expect(warn).toHaveBeenCalledWith(
      '[worker-issues] scan.logged',
      expect.objectContaining({
        worker: 'docs-nu-router',
        issueId: 'iss_scan',
        title: 'Potential vulnerability scan · secret-files · high risk',
        type: 'security',
        status: null,
      }),
    );
  });

  it('logs a scan that names neither its worker nor its issue, answered 404', async () => {
    const warn = vi.spyOn(console, 'warn');
    expect((await post(scanDelivery({ service: null, status: 404 }))).body).toEqual({
      outcome: 'logged',
    });
    expect(warn).toHaveBeenCalledWith(
      '[worker-issues] scan.logged',
      expect.objectContaining({ worker: null, issueId: null, status: 404 }),
    );
  });

  it('logs a scan that names no count and no times as null', async () => {
    const warn = vi.spyOn(console, 'warn');
    const delivery = scanDelivery({ service: 'docs-nu-router' });
    const {
      occurrences: _o,
      first_observed: _f,
      last_observed: _l,
      ...issue
    } = delivery.data.issue;
    await post({ ...delivery, text: '', data: { ...delivery.data, issue } });
    expect(warn).toHaveBeenCalledWith(
      '[worker-issues] scan.logged',
      expect.objectContaining({ count: null, firstSeen: null, lastSeen: null }),
    );
  });

  // worker-issues.md "Vulnerability scans": Cloudflare sends some scan alerts with no usable type.
  it.each(['ISSUE_TYPE_INVALID', null])(
    'logs a router scan sent with type %s, filing nothing, with its count',
    async (type) => {
      const warn = vi.spyOn(console, 'warn');
      expect(
        (await post(scanDelivery({ service: 'docs-nu-router', type, runId: `run_${type}` }))).body,
      ).toEqual({ outcome: 'logged' });
      expect(await cards()).toEqual([]);
      expect(sent).toEqual([]);
      expect(warn).toHaveBeenCalledWith(
        '[worker-issues] scan.logged',
        expect.objectContaining({
          worker: 'docs-nu-router',
          type: type === null ? null : 'invalid',
        }),
      );
    },
  );

  it('files an untyped alert whose title is no scan', async () => {
    const res = await post(
      scanDelivery({
        service: 'docs-nu-router',
        type: 'ISSUE_TYPE_INVALID',
        title: 'TypeError: x is undefined',
      }),
    );
    expect(res.body).not.toEqual({ outcome: 'logged' });
    expect(await cards()).toHaveLength(1);
  });

  it('logs a repeat of the day digest that names no issue', async () => {
    const info = vi.spyOn(console, 'info');
    await post(scanDelivery({ runId: 'run_a', status: 200 }));
    expect((await post(scanDelivery({ runId: 'run_b', service: null }))).body).toEqual({
      outcome: 'repeat',
    });
    expect(info).toHaveBeenCalledWith('[worker-issues] delivery.repeat', {
      issueId: null,
      key: 'scan-digest',
    });
  });

  it('logs a scan the api answered 404', async () => {
    expect((await post(scanDelivery({ status: 404 }))).body).toEqual({ outcome: 'logged' });
    expect(await cards()).toEqual([]);
    expect(sent).toEqual([]);
  });

  it('files the first answered scan of a day as its one digest card, and emails once', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-11-28T06:00:00Z') });
    ledger.countProbeAnswer(Date.now());
    expect((await post(scanDelivery({ runId: 'run_a' }))).body).toEqual({
      outcome: 'filed',
      number: 1,
    });
    expect((await post(scanDelivery({ runId: 'run_b', status: 200 }))).body).toEqual({
      outcome: 'repeat',
    });
    expect((await post(scanDelivery({ runId: 'run_c', service: 'docs-nu-mcp' }))).body).toEqual({
      outcome: 'repeat',
    });
    expect(await cards()).toHaveLength(1);
    expect(sent).toHaveLength(1);
  });

  it('files the next day its own digest', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-11-28T23:59:00Z') });
    await post(scanDelivery({ runId: 'run_a', status: 200 }));
    vi.setSystemTime(Date.parse('2026-11-29T00:01:00Z'));
    expect((await post(scanDelivery({ runId: 'run_b', status: 200 }))).body).toEqual({
      outcome: 'filed',
      number: 2,
    });
  });

  it('gives the day back when its digest can go nowhere, so the next answered scan files it', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-11-28T06:00:00Z') });
    for (let i = 0; i < WORKER_ISSUES_HELD_MAX; i += 1)
      ledger.hold(`k${i}`, { trigger: 'unknown' }, i);
    d1Down = true;
    expect((await post(scanDelivery({ runId: 'run_a', status: 200 }))).status).toBe(503);
    expect(ledger.claim('scan-digest:2026-11-28', Date.now())).toBe('new');
  });
});

// docs/specs/016-platform/worker-issues.md "Vulnerability scans", "Probe answers": a scan on the api or the mcp that
// names no status is told by the probe answers they record.
describe('POST /api/worker-issues, a scan on the api or the mcp that names no status', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-12-04T14:40:00Z') });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('logs it at warn, filing nothing, when no probe was answered that day or the day before', async () => {
    const warn = vi.spyOn(console, 'warn');
    ledger.countProbeAnswer(Date.parse('2026-12-02T10:00:00Z'));
    for (const service of ['docs-nu-api', 'docs-nu-mcp'])
      expect(await post(scanDelivery({ service, runId: `run_${service}` }))).toMatchObject({
        status: 200,
        body: { outcome: 'logged' },
      });
    expect(await cards()).toEqual([]);
    expect(storedRows()).toEqual([]);
    expect(sent).toEqual([]);
    expect(warn).toHaveBeenCalledWith(
      '[worker-issues] scan.logged',
      expect.objectContaining({ why: 'no_probe_answers', worker: 'docs-nu-mcp', probeAnswers: 0 }),
    );
  });

  // Card 77's shape: logged, with what Cloudflare counted, while the api answered no probe.
  it('logs an untyped low-risk secret-files scan on the api, with its count', async () => {
    const warn = vi.spyOn(console, 'warn');
    expect(await post(untypedApiScanDelivery())).toMatchObject({
      status: 200,
      body: { outcome: 'logged' },
    });
    expect(await cards()).toEqual([]);
    expect(sent).toEqual([]);
    expect(warn).toHaveBeenCalledWith('[worker-issues] scan.logged', {
      why: 'no_probe_answers',
      worker: 'docs-nu-api',
      issueId: 'iss_untyped_api_scan',
      title: 'Potential vulnerability scan · secret-files · low risk',
      type: 'invalid',
      status: null,
      count: 249,
      firstSeen: '2026-11-22T18:12:51.000Z',
      lastSeen: '2026-12-04T14:38:01.000Z',
      probeAnswers: 0,
    });
  });

  it("files card 77's shape as the day's digest once a probe was answered", async () => {
    const info = vi.spyOn(console, 'info');
    ledger.countProbeAnswer(Date.now());
    expect((await post(untypedApiScanDelivery())).body).toEqual({ outcome: 'filed', number: 1 });
    expect(sent).toHaveLength(1);
    expect(info).toHaveBeenCalledWith('[worker-issues] scan.answered', {
      worker: 'docs-nu-api',
      probeAnswers: 1,
    });
  });

  it('files it when a probe was answered just before midnight', async () => {
    ledger.countProbeAnswer(Date.parse('2026-12-03T23:59:59Z'));
    vi.setSystemTime(Date.parse('2026-12-04T00:00:30Z'));
    expect((await post(scanDelivery())).body).toEqual({ outcome: 'filed', number: 1 });
  });

  it('files it when the probe answers cannot be read', async () => {
    const info = vi.spyOn(console, 'info');
    ledgerDown = true;
    expect((await post(untypedApiScanDelivery())).body).toEqual({ outcome: 'filed', number: 1 });
    expect(info).toHaveBeenCalledWith('[worker-issues] scan.answered', {
      worker: 'docs-nu-api',
      probeAnswers: null,
    });
  });

  it('files it when there is no ledger to read', async () => {
    delete (db.env as Partial<Env>).WORKER_ISSUES_LEDGER;
    expect((await post(scanDelivery())).body).toEqual({ outcome: 'filed', number: 1 });
  });
});
