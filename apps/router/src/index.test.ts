import { readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import router, { type Env } from './index';

// Dispatch tests for the router (docs/specs/016-platform/router-app.md): every production request
// flows through this table, and a mistake here is a product-wide
// outage, so the path -> (worker, strip) mapping is pinned against
// mock service bindings. The final describe is a cross-app drift
// guard: a NEW top-level live route that never gets a router entry
// silently falls through to marketing's 404, which nothing else
// would catch until production.

function mockFetcher() {
  const urls: string[] = [];
  const requests: Request[] = [];
  const fetcher = {
    fetch: (req: Request) => {
      urls.push(req.url);
      requests.push(req);
      return Promise.resolve(new Response('ok'));
    },
  } as unknown as Fetcher;
  return { fetcher, urls, requests };
}

function makeEnv() {
  const marketing = mockFetcher();
  const live = mockFetcher();
  const api = mockFetcher();
  const telemetry = mockFetcher();
  const help = mockFetcher();
  const env: Env = {
    MARKETING: marketing.fetcher,
    LIVE: live.fetcher,
    API: api.fetcher,
    TELEMETRY: telemetry.fetcher,
    HELP: help.fetcher,
  };
  return { env, marketing, live, api, telemetry, help };
}

const dispatch = (path: string, env: Env) =>
  router.fetch(new Request(`https://docs.nu${path}`), env);

// docs/specs/015-api/api.md "A caller that leaves".
describe('a caller that leaves', () => {
  const ask = (env: Env, init?: RequestInit) => {
    const waitUntil = vi.fn<(work: Promise<unknown>) => void>();
    const answer = router.fetch(new Request('https://docs.nu/api/documents', init), env, {
      waitUntil,
    } as unknown as ExecutionContext);
    // Read before anything is awaited: a caller may leave at any later moment.
    return { answer, heldAtOnce: waitUntil.mock.calls.map(([work]) => work) };
  };

  it('holds a write from the start until the api has answered', async () => {
    const { env } = makeEnv();
    let store = () => {};
    const stored = new Promise<Response>((answer) => {
      store = () => answer(new Response(null, { status: 204 }));
    });
    env.API = { fetch: () => stored } as unknown as Fetcher;
    const { heldAtOnce } = ask(env, { method: 'POST', body: '{}' });
    expect(heldAtOnce).toHaveLength(1);

    const settled = vi.fn();
    void heldAtOnce[0]!.then(settled);
    await new Promise((turn) => setTimeout(turn));
    expect(settled).not.toHaveBeenCalled();

    store();
    await vi.waitFor(() => expect(settled).toHaveBeenCalledOnce());
  });

  it('holds nothing for a read', async () => {
    const { env } = makeEnv();
    const { answer, heldAtOnce } = ask(env);
    expect(heldAtOnce).toEqual([]);
    await answer;
  });
});

describe('production dispatch (service bindings)', () => {
  it('forwards /api/* to the api worker with the prefix KEPT', async () => {
    const { env, api } = makeEnv();
    await dispatch('/api/documents/abc', env);
    expect(api.urls).toEqual(['https://docs.nu/api/documents/abc']);
  });

  // docs/specs/015-api/api.md "Rate limiting": the api's per-IP limits key on the visitor, never on the router in
  // front of it, so every app's visitors never share one bucket.
  it("hands each worker the visitor's own address", async () => {
    const { env, api, telemetry } = makeEnv();
    const from = (path: string) =>
      new Request(`https://docs.nu${path}`, { headers: { 'CF-Connecting-IP': '2001:db8::7' } });
    await router.fetch(from('/api/share/abc'), env);
    await router.fetch(from('/telemetry/x'), env);
    expect(api.requests[0]!.headers.get('CF-Connecting-IP')).toBe('2001:db8::7');
    expect(telemetry.requests[0]!.headers.get('CF-Connecting-IP')).toBe('2001:db8::7');
  });

  it('strips /live off the asset-prefix requests for the live worker', async () => {
    const { env, live } = makeEnv();
    await dispatch('/live/_next/static/chunk.js', env);
    expect(live.urls).toEqual(['https://docs.nu/_next/static/chunk.js']);
  });

  it('strips the basePath for telemetry and help, keeping the query', async () => {
    const { env, telemetry, help } = makeEnv();
    await dispatch('/telemetry/data?window=30', env);
    expect(telemetry.urls).toEqual(['https://docs.nu/data?window=30']);
    await dispatch('/help/canvas/themes/', env);
    expect(help.urls).toEqual(['https://docs.nu/canvas/themes/']);
  });

  it("puts the prefix back on a stripped app's own redirect, keeping its query", async () => {
    const { env } = makeEnv();
    const redirecting = (location: string) =>
      ({
        fetch: () =>
          Promise.resolve(new Response(null, { status: 307, headers: { Location: location } })),
      }) as unknown as Fetcher;
    const res = await dispatch('/help/explorer/folders', {
      ...env,
      HELP: redirecting('/explorer/folders/'),
    });
    expect(res.status).toBe(307);
    expect(res.headers.get('Location')).toBe('/help/explorer/folders/');
    // An absolute one, or one already under the prefix, is left as it is.
    const abs = await dispatch('/help/x', { ...env, HELP: redirecting('https://elsewhere.test/') });
    expect(abs.headers.get('Location')).toBe('https://elsewhere.test/');
    const kept = await dispatch('/help/x', { ...env, HELP: redirecting('/help/y/') });
    expect(kept.headers.get('Location')).toBe('/help/y/');
  });

  it('sends the retired /community paths to marketing as-is, like any unknown address', async () => {
    const { env, marketing } = makeEnv();
    await dispatch('/community', env);
    await dispatch('/community/post/?id=ABCDEFGH23', env);
    expect(marketing.urls).toEqual([
      'https://docs.nu/community',
      'https://docs.nu/community/post/?id=ABCDEFGH23',
    ]);
  });

  it('a bare stripped prefix forwards as the root path', async () => {
    const { env, telemetry } = makeEnv();
    await dispatch('/telemetry', env);
    expect(telemetry.urls).toEqual(['https://docs.nu/']);
  });

  it('forwards the clean live page routes UNstripped', async () => {
    const { env, live } = makeEnv();
    await dispatch('/document/abc123', env);
    await dispatch('/new?blank=1', env);
    expect(live.urls).toEqual(['https://docs.nu/document/abc123', 'https://docs.nu/new?blank=1']);
  });

  it("routes the live app's root-served icon to the live worker", async () => {
    const { env, live } = makeEnv();
    await dispatch('/icon.svg', env);
    expect(live.urls).toEqual(['https://docs.nu/icon.svg']);
  });

  it('serves the licences page and its texts from marketing', async () => {
    // docs/specs/002-project-scope/third-party-licences.md
    const { env, marketing } = makeEnv();
    await dispatch('/about/licences', env);
    await dispatch('/about/licences/texts/0123456789abcdef.txt', env);
    expect(marketing.urls).toEqual([
      'https://docs.nu/about/licences',
      'https://docs.nu/about/licences/texts/0123456789abcdef.txt',
    ]);
  });

  it('hands the front door to the live app (docs/specs/001-project-vision/purpose.md)', async () => {
    const { env, marketing, live } = makeEnv();
    await dispatch('/', env);
    await dispatch('/?s=abc', env);
    expect(live.urls).toEqual(['https://docs.nu/', 'https://docs.nu/?s=abc']);
    expect(marketing.urls).toEqual([]);
  });

  it('serves the marketing site under /about, and everything else from marketing', async () => {
    const { env, marketing, live } = makeEnv();
    await dispatch('/about', env);
    await dispatch('/about/faq', env);
    await dispatch('/about/alternatives/xmind', env);
    await dispatch('/_next/static/chunk.js', env);
    await dispatch('/robots.txt', env);
    await dispatch('/no-such-page', env);
    expect(marketing.urls).toHaveLength(6);
    expect(live.urls).toHaveLength(0);
  });
});

describe("marketing's addresses from before /about", () => {
  it.each([
    ['/faq', 'https://docs.nu/about/faq'],
    ['/ai', 'https://docs.nu/about/ai'],
    ['/features/sharing', 'https://docs.nu/about/features/sharing'],
    ['/alternatives/xmind?ref=x', 'https://docs.nu/about/alternatives/xmind?ref=x'],
    ['/security', 'https://docs.nu/about/security'],
    ['/status', 'https://docs.nu/about/status'],
    ['/licences/texts/a.txt', 'https://docs.nu/about/licences/texts/a.txt'],
    ['/privacy', 'https://docs.nu/about/privacy'],
    ['/terms', 'https://docs.nu/about/terms'],
  ])('redirects %s permanently under /about', async (path, location) => {
    const { env, marketing } = makeEnv();
    const res = await dispatch(path, env);
    expect(res.status).toBe(308);
    expect(res.headers.get('location')).toBe(location);
    expect(marketing.urls).toEqual([]);
  });

  it('covers every marketing page outside /about', async () => {
    // A page the marketing app serves outside app/about/ would never be reached by an old link's
    // redirect, nor kept out of the front door; the move is whole or it is wrong.
    const marketingApp = fileURLToPath(new URL('../../marketing/app', import.meta.url).href);
    const routes = readdirSync(marketingApp).filter(
      (entry) =>
        statSync(`${marketingApp}/${entry}`).isDirectory() &&
        readdirSync(`${marketingApp}/${entry}`).some((file) => /^page\.tsx$/.test(file)),
    );
    expect(routes).toEqual(['about']);
  });
});

describe('local-dev dispatch (origin proxy)', () => {
  it('swaps the origin and keeps the path UNstripped', async () => {
    const fetchMock = vi.fn((_req: Request) => Promise.resolve(new Response('ok')));
    vi.stubGlobal('fetch', fetchMock);
    try {
      await dispatch('/telemetry/data', { TELEMETRY_ORIGIN: 'http://localhost:4003' });
      const req = fetchMock.mock.calls[0]![0];
      // Dev servers serve their own basePath, so no strip on this path.
      expect(req.url).toBe('http://localhost:4003/telemetry/data');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('503s with a pointer at the fix when neither binding nor origin exists', async () => {
    const res = await dispatch('/new', {});
    expect(res.status).toBe(503);
    expect(await res.text()).toContain('wrangler dev --env local');
  });
});

describe('live route drift guard', () => {
  it('routes every top-level apps/live/app segment to the live worker', async () => {
    // `.href` rather than the URL object: this worker's tsconfig loads BOTH
    // @cloudflare/workers-types and node, and each declares a global `URL`.
    // `fileURLToPath` wants Node's, `new URL(...)` resolves to the Workers
    // one, and from @types/node 26 the two are different enough that the call
    // no longer typechecks. A string is the one argument both agree on.
    const liveApp = fileURLToPath(new URL('../../live/app', import.meta.url).href);
    const segments = readdirSync(liveApp).filter((entry) =>
      statSync(`${liveApp}/${entry}`).isDirectory(),
    );
    expect(segments.length).toBeGreaterThan(5); // the read is looking at the right place
    const missed: string[] = [];
    for (const segment of segments) {
      const { env, live } = makeEnv();
      await dispatch(`/${segment}/x`, env);
      if (live.urls.length === 0) missed.push(segment);
    }
    // A segment listed here 404s on marketing in production: add it to
    // LIVE_ROUTE_SEGMENTS in packages/api-schema/src/page-views.ts.
    expect(missed).toEqual([]);
  });
});

describe('bare help-article paths', () => {
  it('redirects a help path that lost its /help prefix', async () => {
    const { env, marketing } = makeEnv();
    const res = await dispatch('/privacy-and-security/data-privacy/', env);
    expect(res.status).toBe(308);
    expect(res.headers.get('location')).toBe(
      'https://docs.nu/help/privacy-and-security/data-privacy/',
    );
    // Never reached marketing's 404, which is what it used to do.
    expect(marketing.urls).toEqual([]);
  });

  it('leaves marketing and live routes alone', async () => {
    for (const path of [
      '/about',
      '/about/faq',
      '/about/alternatives',
      '/about/privacy',
      '/about/terms',
      '/about/security',
      '/.well-known/security.txt',
      '/about/features',
    ]) {
      const { env, marketing } = makeEnv();
      const res = await dispatch(path, env);
      expect(res.status, path).toBe(200);
      expect(marketing.urls.length, path).toBe(1);
    }
    const { env, live } = makeEnv();
    await dispatch('/explorer/recent', env);
    expect(live.urls.length).toBe(1);
  });

  it('covers every help category the registry declares', async () => {
    // The list in index.ts is hand-kept; this is what stops it drifting when
    // the help centre grows a category. `explorer` and `about` are the two exclusions: the
    // live app owns the one, marketing the other.
    const { categories } = await import('@livedoc/help-registry');
    expect(categories.length).toBeGreaterThan(15);
    const missed: string[] = [];
    for (const category of categories) {
      if (category.slug === 'explorer' || category.slug === 'about') continue;
      const { env } = makeEnv();
      const res = await dispatch(`/${category.slug}/an-article/`, env);
      if (res.status !== 308) missed.push(category.slug);
    }
    expect(missed).toEqual([]);
  });
});

// A pull request preview's noindex header (docs/specs/016-platform/preview-deployments.md). A preview is
// public on purpose, so this header is the only thing keeping another copy of every
// marketing and help page out of search results, and it has to reach every
// app on the hostname without touching any of their builds.
describe('preview noindex header', () => {
  const preview = (base: Env): Env => ({ ...base, DEPLOY_ENV: 'preview' });

  it('marks a marketing response noindex on a preview', async () => {
    const { env } = makeEnv();
    const res = await dispatch('/about/faq', preview(env));
    expect(res.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
  });

  it('marks the api and the editor too, not just the indexable pages', async () => {
    for (const path of ['/api/documents/abc', '/document/xyz', '/help/canvas/shadows/']) {
      const { env } = makeEnv();
      const res = await dispatch(path, preview(env));
      expect(res.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
    }
  });

  it('marks the 308 redirect for a prefix-less help article', async () => {
    const { env } = makeEnv();
    const res = await dispatch('/canvas/shadows/', preview(env));
    expect(res.status).toBe(308);
    expect(res.headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
  });

  it('leaves production untouched', async () => {
    const { env } = makeEnv();
    const res = await dispatch('/about/faq', env);
    expect(res.headers.get('X-Robots-Tag')).toBeNull();
  });

  it('leaves any other environment name untouched', async () => {
    const { env } = makeEnv();
    const res = await dispatch('/about/faq', { ...env, DEPLOY_ENV: 'staging' });
    expect(res.headers.get('X-Robots-Tag')).toBeNull();
  });

  it('keeps the response body and status intact', async () => {
    const { env } = makeEnv();
    const res = await dispatch('/about/faq', preview(env));
    expect(res.status).toBe(200);
    await expect(res.text()).resolves.toBe('ok');
  });

  it('passes a 101 WebSocket upgrade through UNTOUCHED', async () => {
    // A Response carrying a `webSocket` cannot be reconstructed: wrapping it
    // to add a header drops the socket and takes realtime collab down on
    // previews only, on the one path a smoke test is least likely to open.
    const socket = { accept: () => {} } as unknown as WebSocket;
    const upgrade = { status: 101, webSocket: socket } as unknown as Response;
    const env: Env = {
      ...makeEnv().env,
      API: { fetch: () => Promise.resolve(upgrade) } as unknown as Fetcher,
      DEPLOY_ENV: 'preview',
    };
    const res = await dispatch('/api/documents/abc/ws', env);
    expect(res).toBe(upgrade);
    expect(res.webSocket).toBe(socket);
  });
});

// docs/specs/016-platform/stale-builds.md "Caching rules": one policy for every site, at the router.
describe('the caching rules', () => {
  const answering = (body: string, init: ResponseInit) =>
    ({ fetch: () => Promise.resolve(new Response(body, init)) }) as unknown as Fetcher;

  it('keeps every site’s pages out of the cache and makes their build assets immutable', async () => {
    const html = { headers: { 'Content-Type': 'text/html' } };
    const env: Env = {
      MARKETING: answering('<html></html>', html),
      LIVE: answering('<html></html>', html),
      HELP: answering('<html></html>', html),
      TELEMETRY: answering('<html></html>', html),
    };
    for (const page of ['/', '/about', '/explorer/unsorted', '/help/canvas/', '/telemetry']) {
      expect((await dispatch(page, env)).headers.get('Cache-Control'), page).toBe('no-store');
    }
    const assets: Env = {
      LIVE: answering('x', { headers: { 'Content-Type': 'text/javascript' } }),
    };
    expect(
      (await dispatch('/live/_next/static/chunks/a.js', assets)).headers.get('Cache-Control'),
    ).toBe('public, max-age=31536000, immutable');
  });

  it('locally passes next dev’s own chunk caching, so a reload runs the edited code', async () => {
    // `next dev` keeps a chunk's name while its content changes, and marks it no-cache for that.
    const devChunk = answering('x', {
      headers: { 'Content-Type': 'text/javascript', 'Cache-Control': 'no-cache, must-revalidate' },
    });
    const local: Env = { DEPLOY_ENV: 'local', LIVE: devChunk };
    expect(
      (await dispatch('/live/_next/static/chunks/a.js', local)).headers.get('Cache-Control'),
    ).toBe('no-cache, must-revalidate');
    // Pages stay out of the cache locally too.
    const page: Env = {
      DEPLOY_ENV: 'local',
      LIVE: answering('<html></html>', { headers: { 'Content-Type': 'text/html' } }),
    };
    expect((await dispatch('/explorer/unsorted', page)).headers.get('Cache-Control')).toBe(
      'no-store',
    );
  });

  it('answers a missing build asset with plain text, not the HTML 404 page', async () => {
    const env: Env = {
      LIVE: answering('<html>404</html>', {
        status: 404,
        headers: { 'Content-Type': 'text/html' },
      }),
    };
    const res = await dispatch('/live/_next/static/css/old.css', env);
    expect(res.status).toBe(404);
    expect(res.headers.get('Content-Type')).toBe('text/plain; charset=utf-8');
  });

  it('leaves the api’s responses as the api sets them', async () => {
    const env: Env = {
      API: answering('<html>docs</html>', {
        headers: { 'Content-Type': 'text/html', 'Cache-Control': 'public, max-age=60' },
      }),
    };
    expect((await dispatch('/api/docs', env)).headers.get('Cache-Control')).toBe(
      'public, max-age=60',
    );
  });
});
