import { describe, expect, it, vi } from 'vitest';
import type { AbuseReportSubmission } from '@livedoc/api-schema';
import { sendAbuseReport } from './send';

// docs/specs/016-platform/abuse-reports.md "Filing" and "The form" (after sending, on failure).

const submission: AbuseReportSubmission = {
  documentId: 'doc_1',
  reason: 'privacy',
  explanation: 'This page publishes my home address.',
  name: 'Ada',
  email: 'ada@example.com',
  goodFaith: true,
};
const respond = (status: number, body?: unknown) =>
  vi.fn(async () => new Response(body === undefined ? null : JSON.stringify(body), { status }));

describe('sendAbuseReport', () => {
  it('posts the report with the identity headers and answers its reference', async () => {
    const fetcher = respond(201, { reference: 'AR-3', emailed: true });
    const out = await sendAbuseReport(submission, {
      fetcher,
      identity: async () => ({ Authorization: 'Bearer t', 'X-Share-Code': 'S', 'X-Owner-Id': '' }),
    });
    expect(out).toEqual({ kind: 'filed', reference: 'AR-3', emailed: true });
    const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/abuse-reports');
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({
      'Content-Type': 'application/json',
      Authorization: 'Bearer t',
      'X-Share-Code': 'S',
    });
    expect(JSON.parse(init.body as string)).toEqual(submission);
  });

  // docs/specs/016-platform/abuse-reports.md "A report without a name"
  it('sends an unnamed child abuse report with the share code alone, and asks for no session', async () => {
    const fetcher = respond(201, { reference: 'AR-3', emailed: false });
    const identity = vi.fn(async () => ({ Authorization: 'Bearer t', 'X-Owner-Id': 'g' }));
    const { name: _name, email: _email, ...unnamed } = submission;
    await sendAbuseReport(
      { ...unnamed, reason: 'child-abuse' },
      { fetcher, identity, shareCode: 'S' },
    );
    const [, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.headers).toEqual({ 'Content-Type': 'application/json', 'X-Share-Code': 'S' });
    expect(init.credentials).toBe('omit');
    expect(init.referrerPolicy).toBe('no-referrer');
    expect(identity).not.toHaveBeenCalled();
  });

  it('says a stored report as stored', async () => {
    expect(
      await sendAbuseReport(submission, {
        fetcher: respond(202, { stored: true, emailed: false }),
        identity: async () => ({}),
      }),
    ).toEqual({ kind: 'stored', emailed: false });
  });

  it('sends without identity when none can be had', async () => {
    const fetcher = respond(202, { stored: true, emailed: false });
    await sendAbuseReport(submission, {
      fetcher,
      identity: () => Promise.reject(new Error('no session token')),
    });
    const [, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.headers).toEqual({ 'Content-Type': 'application/json' });
  });

  it.each([
    [429, 'rate_limited'],
    [400, 'failed'],
    [404, 'failed'],
    [503, 'failed'],
  ] as const)('says a %i as %s', async (status, reason) => {
    const out = await sendAbuseReport(submission, {
      fetcher: respond(status, { error: 'x' }),
      identity: async () => ({}),
    });
    expect(out).toEqual({ kind: 'failed', reason });
  });

  it('says a request that never answered as failed', async () => {
    const out = await sendAbuseReport(submission, {
      fetcher: () => Promise.reject(new Error('offline')),
      identity: async () => ({}),
    });
    expect(out).toEqual({ kind: 'failed', reason: 'failed' });
  });
});
