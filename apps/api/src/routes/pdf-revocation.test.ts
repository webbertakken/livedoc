// The revocation relay (docs/specs/035-pdf-documents/signing.md "The revocation relay"): the addresses are the caller's
// to give, so one test per refusal; only the address the certificate names is fetched, by GET, its reply answered as
// it came; the logs hold the host alone.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PDF_REVOCATION_CERTIFICATE_MAX_BYTES,
  PDF_REVOCATION_REPLY_MAX_BYTES,
  PDF_REVOCATION_REQUEST_MAX_BYTES,
  PDF_TIME_STAMP_TIMEOUT_MS,
} from '@livedoc/pdf-documents';
import { testPki, TEST_PKI_CRL, TEST_PKI_OCSP, type TestPki } from '@livedoc/pdf-documents/testing';
import type { Env } from '../types';
import type { WorkbenchContext } from './context';
import { handlePdf } from './pdf';
import { makeTestRouteContext } from './test-route-context';

const REPLY = Uint8Array.of(0x30, 0x03, 0x0a, 0x01, 0x00);
let pki: TestPki;

beforeAll(async () => {
  pki = await testPki();
});

const base64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));

type Options = {
  on?: boolean;
  owner?: string | null;
  limited?: boolean;
  token?: boolean;
  workbench?: boolean;
  type?: string;
  body?: unknown;
  raw?: Uint8Array;
};

const limit = vi.fn();

function relay(opts: Options = {}) {
  const ctx = makeTestRouteContext('POST', '/api/pdf/revocation', {
    owner: opts.owner === undefined ? 'owner-1' : opts.owner,
    ...(opts.token ? { token: { id: 'tok-1' } } : {}),
    ...(opts.workbench ? { workbench: { sessionId: 'w1' } as unknown as WorkbenchContext } : {}),
    env: {
      ...(opts.on === false
        ? {}
        : { PDF_TIME_STAMP_URL: 'https://tsa.example/tsr', PDF_TIME_STAMP_NAME: 'Test Authority' }),
      PDF_TIME_STAMP_RATE_LIMITER: { limit },
    } as unknown as Env,
  });
  limit.mockImplementation(async () => ({ success: !opts.limited }));
  const body =
    opts.raw ??
    new TextEncoder().encode(
      JSON.stringify(
        opts.body ?? {
          kind: 'ocsp',
          certificate: base64(pki.signerCertificate),
          issuer: base64(pki.root),
        },
      ),
    );
  const request = new Request(ctx.request.url, {
    method: 'POST',
    headers: { 'Content-Type': opts.type ?? 'application/json' },
    body: body.slice(),
  });
  return handlePdf({ ...ctx, request });
}

const refusal = async (res: Response) => ({
  status: res.status,
  error: (await res.json<{ error: string }>()).error,
});

/** The web as the relay sees it: DNS over HTTPS by host, and each address by its handler. */
let hosts: Record<string, string>;
let pages: Record<string, () => Response | Promise<Response>>;
const fetched: string[] = [];
let info: ReturnType<typeof spyInfo>;
const spyInfo = () => vi.spyOn(console, 'info').mockImplementation(() => {});

beforeEach(() => {
  fetched.length = 0;
  hosts = { 'ocsp.pki.test': '203.0.113.7', 'crl.pki.test': '203.0.113.8' };
  pages = {
    [TEST_PKI_CRL]: () => new Response(REPLY.slice()),
  };
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    if (url.host === 'cloudflare-dns.com') {
      const name = url.searchParams.get('name') ?? '';
      const ip = hosts[name];
      const type = url.searchParams.get('type') === 'A' ? 1 : 28;
      return Response.json({ Answer: ip && type === 1 ? [{ type: 1, data: ip }] : [] });
    }
    fetched.push(url.href);
    expect(init?.method).toBe('GET');
    const aborted = new Promise<Response>((_, reject) =>
      init?.signal?.addEventListener('abort', () => reject(new DOMException('late', 'AbortError'))),
    );
    if (url.href.startsWith(TEST_PKI_OCSP)) return new Response(REPLY.slice());
    const page = pages[url.href];
    return page ? Promise.race([page(), aborted]) : new Response(null, { status: 404 });
  });
  info = spyInfo();
});

afterEach(() => {
  vi.unstubAllGlobals();
  info.mockRestore();
  limit.mockReset();
});

const logged = () => info.mock.calls.map((call) => String(call[0]));

describe('the revocation relay', () => {
  it('fetches the OCSP responder the certificate names by GET and answers the reply as it came', async () => {
    const res = await relay();
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('application/ocsp-response');
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(REPLY);
    expect(fetched).toHaveLength(1);
    expect(fetched[0]!.startsWith(TEST_PKI_OCSP)).toBe(true);
    expect(limit).toHaveBeenCalledWith({ key: 'revocation:owner-1' });
    expect(logged()).toEqual([
      expect.stringMatching(
        /^\[revocation\] fetched kind=ocsp host=ocsp\.pki\.test bytes=5 ms=\d+$/,
      ),
    ]);
  });

  it('fetches the CRL distribution point the certificate names', async () => {
    const res = await relay({ body: { kind: 'crl', certificate: base64(pki.signerCertificate) } });
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('application/pkix-crl');
    expect(fetched).toEqual([TEST_PKI_CRL]);
  });

  it('is not there where no authority is named', async () => {
    expect(await refusal(await relay({ on: false }))).toEqual({
      status: 404,
      error: 'not_enabled',
    });
    expect(fetched).toEqual([]);
  });

  it('asks who asks, and refuses an API token and a workbench session', async () => {
    expect((await relay({ owner: null })).status).toBe(400);
    expect((await relay({ token: true })).status).toBe(403);
    expect((await relay({ workbench: true })).status).toBe(403);
    expect(logged()).toContain('[revocation] refused reason=forbidden');
  });

  it('refuses past the rate', async () => {
    expect((await relay({ limited: true })).status).toBe(429);
    expect(fetched).toEqual([]);
  });

  it.each([
    ['type', { type: 'text/plain' }],
    ['size', { raw: new Uint8Array(PDF_REVOCATION_REQUEST_MAX_BYTES + 1) }],
    ['json', { raw: new TextEncoder().encode('{') }],
    ['kind', { body: { kind: 'ftp', certificate: 'AA==' } }],
    ['certificate', { body: { kind: 'crl', certificate: 'not base64!' } }],
    ['certificate', { body: { kind: 'crl', certificate: base64(Uint8Array.of(0x30, 0)) } }],
    [
      'certificate',
      {
        body: {
          kind: 'crl',
          certificate: base64(new Uint8Array(PDF_REVOCATION_CERTIFICATE_MAX_BYTES + 1)),
        },
      },
    ],
  ])('refuses a request that is not one (%s)', async (why, opts) => {
    expect(await refusal(await relay(opts))).toEqual({ status: 400, error: 'not_a_request' });
    expect(logged()).toContain(`[revocation] refused reason=not_a_request why=${why}`);
    expect(fetched).toEqual([]);
  });

  it('refuses an OCSP request with no issuer', async () => {
    const body = { kind: 'ocsp', certificate: base64(pki.signerCertificate) };
    expect(await refusal(await relay({ body }))).toEqual({ status: 400, error: 'not_a_request' });
    expect(logged()).toContain('[revocation] refused reason=not_a_request why=issuer');
  });

  it('says so where the certificate names no address of that kind', async () => {
    const body = { kind: 'crl', certificate: base64(pki.root) };
    expect(await refusal(await relay({ body }))).toEqual({ status: 404, error: 'no_revocation' });
    const ftp = await pki.issue({ crl: 'ftp://crl.pki.test/root.crl' });
    expect(await refusal(await relay({ body: { kind: 'crl', certificate: base64(ftp) } }))).toEqual(
      { status: 404, error: 'no_revocation' },
    );
    expect(fetched).toEqual([]);
  });

  const crlAt = async (crl: string) =>
    refusal(await relay({ body: { kind: 'crl', certificate: base64(await pki.issue({ crl })) } }));

  it.each([
    ['address_refused', 'http://crl.pki.test:8080/root.crl'],
    ['address_refused', 'http://127.0.0.1/root.crl'],
    ['address_refused', 'http://user:pass@crl.pki.test/root.crl'],
    ['host_refused', 'http://private.pki.test/root.crl'],
  ])('refuses an address that is not public (%s: %s)', async (why, crl) => {
    hosts['private.pki.test'] = '10.0.0.1';
    expect(await crlAt(crl)).toEqual({ status: 502, error: 'no_answer' });
    expect(logged()).toContain(`[revocation] refused reason=no_answer why=${why}`);
    expect(fetched).toEqual([]);
  });

  it('follows a redirect to its own host alone, and no more than the most', async () => {
    const to = (location: string) => () =>
      new Response(null, { status: 302, headers: { location } });
    pages['http://crl.pki.test/moved.crl'] = to('/root.crl');
    pages['http://crl.pki.test/away.crl'] = to('http://ocsp.pki.test/root.crl');
    pages['http://crl.pki.test/loop.crl'] = to('/loop.crl');
    expect(
      (
        await relay({
          body: {
            kind: 'crl',
            certificate: base64(await pki.issue({ crl: 'http://crl.pki.test/moved.crl' })),
          },
        })
      ).status,
    ).toBe(200);
    expect(await crlAt('http://crl.pki.test/away.crl')).toEqual({
      status: 502,
      error: 'no_answer',
    });
    expect(logged()).toContain('[revocation] refused reason=no_answer why=redirect_refused');
    expect(await crlAt('http://crl.pki.test/loop.crl')).toEqual({
      status: 502,
      error: 'no_answer',
    });
    expect(logged()).toContain('[revocation] refused reason=no_answer why=too_many_redirects');
  });

  it.each([
    ['status_500', () => new Response('down', { status: 500 })],
    [
      'too_large',
      () => new Response(new Uint8Array(PDF_REVOCATION_REPLY_MAX_BYTES + 1).fill(0x30)),
    ],
    ['not-der', () => new Response('<html>')],
    ['network:TypeError', () => Promise.reject(new TypeError('down'))],
  ])('answers no_answer where the service fails (%s)', async (why, page) => {
    pages[TEST_PKI_CRL] = page;
    expect(await crlAt(TEST_PKI_CRL)).toEqual({ status: 502, error: 'no_answer' });
    expect(logged()).toContain(`[revocation] refused reason=no_answer why=${why}`);
  });

  it('answers no_answer where the service is too slow', async () => {
    pages[TEST_PKI_CRL] = () => new Promise<Response>(() => {});
    const body = { kind: 'crl', certificate: base64(pki.signerCertificate) };
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      let settled = false;
      const answered = relay({ body }).then(refusal);
      void answered.finally(() => (settled = true));
      for (let waited = 0; !settled && waited < PDF_TIME_STAMP_TIMEOUT_MS * 2; waited += 1_000)
        await vi.advanceTimersByTimeAsync(1_000);
      expect(await answered).toEqual({ status: 502, error: 'no_answer' });
      expect(logged()).toContain('[revocation] refused reason=no_answer why=timeout');
    } finally {
      vi.useRealTimers();
    }
  });

  it('is POST alone, and nothing else under /api/pdf', async () => {
    const ctx = makeTestRouteContext('GET', '/api/pdf/revocation', { owner: 'owner-1' });
    expect((await handlePdf(ctx)).status).toBe(405);
    const other = makeTestRouteContext('POST', '/api/pdf/constructor', { owner: 'owner-1' });
    expect((await handlePdf(other)).status).toBe(404);
  });
});
