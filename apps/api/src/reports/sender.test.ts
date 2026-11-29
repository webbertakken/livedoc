import { describe, expect, it } from 'vitest';
import { signOwnerId } from '../auth/owner-signature';
import { makeTestRouteContext } from '../routes/test-route-context';
import type { Env } from '../types';
import { resolveReportSender } from './sender';

// docs/specs/016-platform/bug-reports.md "Filing" step 3: the sender comes from the request's identity, never its
// body, and a guest id must prove itself where the host signs them.

const GUEST = '0f8fad5b-d9cb-469f-a165-70867728950e';
const signing = { BETTER_AUTH_SECRET: 'a-test-secret-long-enough-to-sign-with-123' } as Env;

const ctx = (opts: Parameters<typeof makeTestRouteContext>[2]) =>
  makeTestRouteContext('POST', '/api/bug-reports', opts);

const resolveBugReporter = (c: Parameters<typeof resolveReportSender>[0]) =>
  resolveReportSender(c, '[bug-reports]');

describe('resolveReportSender', () => {
  it('names a verified account', async () => {
    expect(await resolveBugReporter(ctx({ verifiedAccountId: 'acct_1' }))).toEqual({
      kind: 'account',
      id: 'acct_1',
    });
  });

  it('names a guest on a host that signs nothing', async () => {
    expect(await resolveBugReporter(ctx({ headers: { 'X-Owner-Id': GUEST } }))).toEqual({
      kind: 'guest',
      id: GUEST,
    });
  });

  it('names a guest whose id is signed where the host signs them', async () => {
    const sig = await signOwnerId(signing, GUEST);
    const reporter = await resolveBugReporter(
      ctx({ env: signing, headers: { 'X-Owner-Id': GUEST, 'X-Owner-Sig': sig! } }),
    );
    expect(reporter).toEqual({ kind: 'guest', id: GUEST });
  });

  it('files an unsigned guest as anonymous where the host signs them', async () => {
    expect(
      await resolveBugReporter(ctx({ env: signing, headers: { 'X-Owner-Id': GUEST } })),
    ).toEqual({ kind: 'anonymous', id: null });
  });

  it('files an account id sent as the guest header as anonymous', async () => {
    expect(await resolveBugReporter(ctx({ headers: { 'X-Owner-Id': 'acct_webber' } }))).toEqual({
      kind: 'anonymous',
      id: null,
    });
  });

  it('files a request with no identity as anonymous', async () => {
    expect(await resolveBugReporter(ctx({}))).toEqual({ kind: 'anonymous', id: null });
  });
});
