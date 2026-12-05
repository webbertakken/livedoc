// The time stamp relay (docs/specs/035-pdf-documents/signing.md "The relay"): one test per refusal, the query handed to
// the named authority alone with its credentials, its reply answered as it came, and logs that hold no bytes.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PDF_TIME_STAMP_QUERY_MAX_BYTES,
  PDF_TIME_STAMP_REPLY_MAX_BYTES,
} from '@livedoc/pdf-documents';
import { testTimeStampQuery } from '@livedoc/pdf-documents/testing';
import type { Env } from '../types';
import type { WorkbenchContext } from './context';
import { handlePdf } from './pdf';
import { makeTestRouteContext } from './test-route-context';

const AUTHORITY = 'https://tsa.example/tsr';
const QUERY = testTimeStampQuery();
const REPLY = Uint8Array.of(0x30, 0x05, 0x30, 0x03, 0x02, 0x01, 0x00);

type Options = {
  on?: boolean;
  owner?: string | null;
  limited?: boolean;
  token?: boolean;
  workbench?: boolean;
  type?: string;
  body?: Uint8Array;
  method?: string;
  path?: string;
};

function relay(opts: Options = {}) {
  const ctx = makeTestRouteContext(opts.method ?? 'POST', opts.path ?? '/api/pdf/time-stamp', {
    owner: opts.owner === undefined ? 'owner-1' : opts.owner,
    ...(opts.token ? { token: { id: 'tok-1' } } : {}),
    ...(opts.workbench ? { workbench: { sessionId: 'w1' } as unknown as WorkbenchContext } : {}),
    env: {
      ...(opts.on === false
        ? {}
        : {
            PDF_TIME_STAMP_URL: AUTHORITY,
            PDF_TIME_STAMP_NAME: 'Test Authority',
            PDF_TIME_STAMP_AUTHORIZATION: 'Basic dGVzdDp0ZXN0',
          }),
      PDF_TIME_STAMP_RATE_LIMITER: { limit: vi.fn(async () => ({ success: !opts.limited })) },
    } as unknown as Env,
  });
  const request = new Request(ctx.request.url, {
    method: opts.method ?? 'POST',
    headers: { 'Content-Type': opts.type ?? 'application/timestamp-query' },
    ...((opts.method ?? 'POST') === 'POST' ? { body: (opts.body ?? QUERY).slice() } : {}),
  });
  return handlePdf({ ...ctx, request });
}

const refusal = async (res: Response) => ({
  status: res.status,
  error: (await res.json<{ error: string }>()).error,
});

let answer: () => Response | Promise<Response>;
const asked: { url: string; init: RequestInit | undefined }[] = [];
let info: ReturnType<typeof spyInfo>;
const spyInfo = () => vi.spyOn(console, 'info').mockImplementation(() => {});

beforeEach(() => {
  asked.length = 0;
  answer = () =>
    new Response(REPLY.slice(), { headers: { 'Content-Type': 'application/timestamp-reply' } });
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    asked.push({ url: input instanceof Request ? input.url : input.toString(), init });
    return answer();
  });
  info = spyInfo();
});

afterEach(() => {
  vi.unstubAllGlobals();
  info.mockRestore();
});

const logged = () => info.mock.calls.map((call) => String(call[0]));

describe('POST /api/pdf/time-stamp', () => {
  it('hands the query to the named authority alone, with its credentials, and answers its reply as it came', async () => {
    const res = await relay();
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/timestamp-reply');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(REPLY);
    expect(asked).toHaveLength(1);
    const [{ url, init }] = asked as [(typeof asked)[number]];
    expect(url).toBe(AUTHORITY);
    expect(init?.method).toBe('POST');
    expect(init?.redirect).toBe('manual');
    const headers = new Headers(init?.headers);
    expect(headers.get('content-type')).toBe('application/timestamp-query');
    expect(headers.get('authorization')).toBe('Basic dGVzdDp0ZXN0');
    expect(new Uint8Array(init?.body as Uint8Array)).toEqual(QUERY);
    expect(logged()).toEqual([
      expect.stringMatching(/^\[time-stamp\] relayed status=200 bytes=7 ms=\d+$/),
    ]);
  });

  it('is not there where no authority is named', async () => {
    expect(await refusal(await relay({ on: false }))).toEqual({
      status: 404,
      error: 'not_enabled',
    });
    expect(asked).toHaveLength(0);
  });

  it('asks who is asking, refuses a token or a workbench session, and holds each owner to the rate', async () => {
    expect((await relay({ owner: null })).status).toBe(400);
    expect((await relay({ token: true })).status).toBe(403);
    expect((await relay({ workbench: true })).status).toBe(403);
    expect((await relay({ limited: true })).status).toBe(429);
    expect(asked).toHaveLength(0);
  });

  it('refuses what is not a time stamp query: its type, its shape or its size', async () => {
    for (const opts of [
      { type: 'application/octet-stream' },
      { body: Uint8Array.of(0x04, 0x01, 0x00) },
      { body: Uint8Array.of(0x30, 0x03, 0x02, 0x01, 0x01) },
      { body: Uint8Array.of(...QUERY, 0) },
      { body: new Uint8Array(PDF_TIME_STAMP_QUERY_MAX_BYTES + 1).fill(0x30) },
      { body: new Uint8Array() },
    ])
      expect(await refusal(await relay(opts))).toEqual({ status: 400, error: 'not_a_query' });
    expect(asked).toHaveLength(0);
  });

  it('answers no_answer for an authority that fails, redirects, answers otherwise, too much, or not at all', async () => {
    const replies: (() => Response | Promise<Response>)[] = [
      () => new Response('busy', { status: 503 }),
      () =>
        new Response(null, { status: 302, headers: { location: 'https://elsewhere.example/' } }),
      () => new Response('<html/>', { headers: { 'Content-Type': 'text/html' } }),
      () =>
        new Response(new Uint8Array(PDF_TIME_STAMP_REPLY_MAX_BYTES + 1), {
          headers: { 'Content-Type': 'application/timestamp-reply' },
        }),
      () => Promise.reject(new DOMException('timed out', 'TimeoutError')),
    ];
    for (const reply of replies) {
      answer = reply;
      expect(await refusal(await relay())).toEqual({ status: 502, error: 'no_answer' });
    }
    expect(logged().every((line) => line.startsWith('[time-stamp] refused reason=no_answer'))).toBe(
      true,
    );
  });

  it('answers only a POST to its own path', async () => {
    expect((await relay({ method: 'GET' })).status).toBe(405);
    expect((await relay({ path: '/api/pdf/elsewhere' })).status).toBe(404);
  });
});
