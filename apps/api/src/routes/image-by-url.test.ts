// A picture by its address (docs/specs/009-elements/images.md "A picture by its address"): one test per refusal the
// spec names, the picture answered as its bytes with the bytes' type, and the logs that never hold the address.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../types';
import { MAX_IMAGE_BYTES } from '../limits';
import type { WorkbenchContext } from './context';
import { handleImages } from './images';
import { IMAGE_URL_LENGTH_MAX, originalNameOfAddress, pictureAddress } from './image-by-url';
import { makeTestRouteContext } from './test-route-context';

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 1, 2]);
const SVG = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>');
const HTML = new TextEncoder().encode('<!doctype html><title>not a picture</title>');

// The web the Worker sees: DNS over HTTPS (some names private) and a few addresses.
const DNS: Record<string, string[]> = {
  'pics.example': ['93.184.216.34'],
  'other.example': ['93.184.216.35'],
  'inside.example': ['10.0.0.5'],
  'half.example': ['93.184.216.36', '192.168.1.1'],
  'metadata.example': ['169.254.169.254'],
};
const asked: { url: string; init?: RequestInit }[] = [];
let slow = false;

function stubWeb(): void {
  asked.length = 0;
  slow = false;
  vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input.toString());
    if (url.hostname === 'cloudflare-dns.com') {
      const name = url.searchParams.get('name')!;
      const type = url.searchParams.get('type') === 'A' ? 1 : 28;
      return Response.json({
        Answer: (DNS[name] ?? []).map((data) => ({ type, data })).filter((a) => a.type === 1),
      });
    }
    asked.push({ url: url.href, init });
    const redirect = (location: string) =>
      new Response(null, { status: 302, headers: { location } });
    switch (url.pathname) {
      case '/cat%20photo.png':
      case '/a.png':
        return new Response(PNG, { headers: { 'content-type': 'image/png; charset=binary' } });
      case '/lying.png':
        return new Response(PNG, { headers: { 'content-type': 'image/jpeg' } });
      case '/page.png':
        return new Response(HTML, { headers: { 'content-type': 'image/png' } });
      case '/named-html':
        return new Response(PNG, { headers: { 'content-type': 'text/html' } });
      case '/a.svg':
        return new Response(SVG, { headers: { 'content-type': 'image/svg+xml' } });
      case '/huge.png':
        return new Response(new Uint8Array(MAX_IMAGE_BYTES + 1), {
          headers: { 'content-type': 'image/png' },
        });
      case '/moved':
        return redirect('https://other.example/a.png');
      case '/to-http':
        return redirect('http://other.example/a.png');
      case '/to-inside':
        return redirect('https://inside.example/a.png');
      case '/to-literal':
        return redirect('https://169.254.169.254/latest/meta-data');
      case '/loop':
        return redirect('/loop');
      case '/slow':
        slow = true;
        return new Promise<Response>((_, reject) =>
          init?.signal?.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError')),
          ),
        );
      default:
        return new Response('', { status: 404 });
    }
  });
}

type Options = {
  owner?: string | null;
  on?: boolean;
  images?: boolean;
  limited?: boolean;
  token?: boolean;
  workbench?: boolean;
};

const byUrl = (address: string, opts: Options = {}) =>
  handleImages(
    makeTestRouteContext(
      'GET',
      `/api/images/by-url?${new URLSearchParams({ url: address }).toString()}`,
      {
        owner: opts.owner === undefined ? 'owner-1' : opts.owner,
        ...(opts.token ? { token: { id: 'tok-1' } } : {}),
        ...(opts.workbench
          ? { workbench: { sessionId: 'w1' } as unknown as WorkbenchContext }
          : {}),
        env: {
          IMAGES:
            opts.images === false ? undefined : { get: vi.fn(), put: vi.fn(), delete: vi.fn() },
          IMAGES_BY_URL: opts.on === false ? undefined : 'on',
          IMAGE_URL_RATE_LIMITER: {
            limit: vi.fn(async () => ({ success: !opts.limited })),
          },
        } as unknown as Env,
      },
    ),
  );

const refusal = async (res: Response) => ({
  status: res.status,
  error: (await res.json<{ error: string }>()).error,
});

let info: ReturnType<typeof spyInfo>;
const spyInfo = () => vi.spyOn(console, 'info').mockImplementation(() => {});

beforeEach(() => {
  stubWeb();
  info = spyInfo();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  info.mockRestore();
});

describe('GET /api/images/by-url', () => {
  it('answers the picture’s bytes with their own type, run nothing, kept nowhere, named by its address', async () => {
    const res = await byUrl('https://pics.example/cat%20photo.png?token=secret');
    expect(res.status).toBe(200);
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(PNG);
    expect(res.headers.get('content-type')).toBe('image/png');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(res.headers.get('x-image-original-name')).toBe('cat%20photo.png');
    // Sent as itself, with no cookie, credential or referrer of the caller.
    const headers = new Headers(asked[0]!.init?.headers);
    expect(headers.get('user-agent')).toBe('livedoc-image/1.0 (+https://docs.nu)');
    expect(headers.get('cookie')).toBeNull();
    expect(headers.get('authorization')).toBeNull();
    expect(headers.get('referer')).toBeNull();
    expect(info).toHaveBeenCalledWith('[image-url] fetched', {
      host: 'pics.example',
      type: 'image/png',
      bytes: PNG.byteLength,
      ms: expect.any(Number),
      hops: 0,
    });
    expect(JSON.stringify(info.mock.calls)).not.toContain('secret');
  });

  it('follows a redirect to a public https address, checked as the first', async () => {
    const res = await byUrl('https://pics.example/moved');
    expect(res.status).toBe(200);
    expect(info).toHaveBeenCalledWith(
      '[image-url] fetched',
      expect.objectContaining({ host: 'pics.example', hops: 1 }),
    );
  });

  it.each([
    ['not turned on', { on: false }, 404, 'not_enabled'],
    ['an API token', { token: true }, 403, 'forbidden'],
    ['a workbench session', { workbench: true }, 403, 'forbidden'],
    ['over the rate', { limited: true }, 429, 'rate_limited'],
  ] as const)('refuses %s', async (_, opts, status, error) => {
    expect(await refusal(await byUrl('https://pics.example/a.png', opts))).toEqual({
      status,
      error,
    });
    expect(asked).toHaveLength(0);
    expect(info).toHaveBeenCalledWith(
      '[image-url] refused',
      expect.objectContaining({ reason: error, owner: 'owner-1' }),
    );
  });

  it('answers 503 without picture storage, and 400 with no owner', async () => {
    expect((await byUrl('https://pics.example/a.png', { images: false })).status).toBe(503);
    expect((await byUrl('https://pics.example/a.png', { owner: null })).status).toBe(400);
  });

  it.each([
    ['http', 'http://pics.example/a.png'],
    ['another port', 'https://pics.example:8443/a.png'],
    ['a user and password', 'https://user:pw@pics.example/a.png'],
    ['a user', 'https://user@pics.example/a.png'],
    ['another scheme', 'ftp://pics.example/a.png'],
    ['no address', ''],
    ['not an address', 'pics.example/a.png'],
    ['too long', `https://pics.example/${'a'.repeat(IMAGE_URL_LENGTH_MAX)}`],
  ])('refuses an address with %s: url_refused', async (_, address) => {
    expect(await refusal(await byUrl(address))).toEqual({ status: 400, error: 'url_refused' });
    expect(asked).toHaveLength(0);
  });

  it.each([
    ['a loopback address', 'https://127.0.0.1/a.png'],
    ['a private address', 'https://10.1.2.3/a.png'],
    ['a link-local address', 'https://169.254.1.1/a.png'],
    ['the cloud metadata address', 'https://169.254.169.254/latest/meta-data'],
    ['a shared (CGNAT) address', 'https://100.64.0.1/a.png'],
    ['an IPv6 loopback', 'https://[::1]/a.png'],
    ['an IPv6 unique-local address', 'https://[fd00::1]/a.png'],
    ['an IPv4-mapped loopback', 'https://[::ffff:127.0.0.1]/a.png'],
    ['localhost', 'https://localhost/a.png'],
    ['a .local name', 'https://printer.local/a.png'],
    ['a name resolving to a private address', 'https://inside.example/a.png'],
    ['a name with one private answer of two', 'https://half.example/a.png'],
    ['a name resolving to the metadata address', 'https://metadata.example/a.png'],
    ['a name that does not resolve', 'https://nowhere.example/a.png'],
    ['a redirect to http', 'https://pics.example/to-http'],
    ['a redirect to a private host', 'https://pics.example/to-inside'],
    ['a redirect to the metadata address', 'https://pics.example/to-literal'],
  ])('refuses %s: host_refused', async (_, address) => {
    expect(await refusal(await byUrl(address))).toEqual({ status: 422, error: 'host_refused' });
    // Nothing but a public host is ever asked.
    expect(asked.map((a) => new URL(a.url).hostname).filter((h) => h !== 'pics.example')).toEqual(
      [],
    );
  });

  it('refuses past its redirects: too_many_redirects', async () => {
    expect(await refusal(await byUrl('https://pics.example/loop'))).toEqual({
      status: 422,
      error: 'too_many_redirects',
    });
    expect(asked).toHaveLength(4);
  });

  it('refuses a status that is not 2xx: fetch_failed', async () => {
    expect(await refusal(await byUrl('https://pics.example/missing.png'))).toEqual({
      status: 422,
      error: 'fetch_failed',
    });
  });

  it('gives up past its time: timeout', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const answered = byUrl('https://pics.example/slow');
    await vi.waitFor(() => expect(slow).toBe(true));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await refusal(await answered)).toEqual({ status: 504, error: 'timeout' });
  });

  it('stops reading past the gallery’s per-file cap: file_too_large', async () => {
    expect(await refusal(await byUrl('https://pics.example/huge.png'))).toEqual({
      status: 413,
      error: 'file_too_large',
    });
  });

  it.each([
    ['an SVG', 'https://pics.example/a.svg'],
    ['a page named a picture', 'https://pics.example/page.png'],
    ['a picture named a page', 'https://pics.example/named-html'],
    ['a type and bytes that disagree', 'https://pics.example/lying.png'],
  ])('refuses %s: not_an_image', async (_, address) => {
    expect(await refusal(await byUrl(address))).toEqual({ status: 415, error: 'not_an_image' });
  });
});

describe('pictureAddress and originalNameOfAddress', () => {
  it('keeps an https address on its own port, and names it by its last segment', () => {
    expect(pictureAddress('https://pics.example:443/a.png')?.href).toBe(
      'https://pics.example/a.png',
    );
    expect(pictureAddress(null)).toBeNull();
    expect(originalNameOfAddress(new URL('https://pics.example/dir/b%C3%A9.png'))).toBe(
      'b%C3%A9.png',
    );
    expect(originalNameOfAddress(new URL('https://pics.example/'))).toBe('image');
  });
});
