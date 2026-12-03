#!/usr/bin/env node
// E2E stack (docs/specs/003-system-architecture/e2e-smoke.md): the two-process stack the Playwright smoke suite
// runs against — the real static `apps/live/out` build served with the
// production router/worker rewrites, plus the api worker on a local D1.
// Dependency-free (node builtins) so it adds nothing to install cost.
//
// Boots:
//   1. api — apps/api on Miniflare (scripts/e2e-api.mjs) after applying the D1
//      migrations to a fresh local database, so persistence works.
//   2. live — a static file server for `out/` that reproduces the three
//      things production does (docs/specs/003-system-architecture/e2e-smoke.md): strip the `/live` assetPrefix,
//      rewrite `/document/*` to the single placeholder, and proxy
//      `/api/*` (WebSocket upgrades included) to the api worker so the app
//      is same-origin.
//
// Foregrounds both and stays alive; Playwright's webServer waits on the
// live port. SIGINT/SIGTERM tears the whole tree down.

import { spawn } from 'node:child_process';
import http from 'node:http';
import net from 'node:net';
import {
  cpSync,
  createReadStream,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { compressedFile, isCompressible, pickEncoding } from './e2e-compression.mjs';
import { renameChunkReferences } from './e2e-deploy-rewrite.mjs';
// The caching rules production's router applies (docs/specs/016-platform/stale-builds.md), run from
// the same file: type-only TypeScript, which Node runs as is.
import {
  HTML_CACHE_CONTROL,
  IMMUTABLE_CACHE_CONTROL,
  cacheRule,
  isBuildAsset,
} from '../apps/router/src/cache-policy.ts';
import { EXPLORER_LANDING_PATH } from '../apps/live/lib/explorer-landing.ts';
import {
  isWorkspaceFramePath,
  WORKSPACE_FRAME_PAGE,
} from '../apps/live/lib/workbench/workbench-frame-path.ts';
// Every page enforces Trusted Types in production (docs/specs/016-platform/trusted-types.md), so the suite runs
// against the same header: a violation throws in the page, and the pageErrors fixture fails the spec on it.
import { TRUSTED_TYPES_CSP } from '../packages/ui/src/trusted-types-csp.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// One export serves every run, guest-only and signed-in alike: sign-in is the api's answer at runtime
// (docs/specs/014-identity/auth-and-guest-access.md "Deployment modes"), never a build switch.
const OUT_DIR = path.join(ROOT, 'apps', 'live', 'out');
// The builds a simulated deploy (POST /__e2e/deploy) made: copies whose chunk files carry new
// names, as a real deploy's do. Deploy n is served from deployDirs[n - 1].
const deployDirs = [];
// Production's caching, as a browser meets it (docs/specs/016-platform/stale-builds.md): Cloudflare's
// asset server marks every file `public, max-age=0, must-revalidate` with an ETag, and the router's
// caching rules then make pages `no-store` and build assets immutable. E2E_CACHE_POLICY=off serves
// without the router's rules, as production did before them.
const ASSET_SERVER_CACHE_CONTROL = 'public, max-age=0, must-revalidate';
const CACHE_POLICY = process.env.E2E_CACHE_POLICY !== 'off';
// Set by POST /__e2e/assets-out-of-cache, cleared by the next simulated deploy: build assets go out
// `no-store`, so the browser keeps a page but not its chunks, as a cache that evicted them (or never
// held a lazily loaded one) does.
//
// Both belong to the browser context that asked (a cookie each, which `page.request` shares with
// its page), never to the whole stack: the suite runs in parallel, and a deploy every test saw
// would pull chunks from under pages that never asked for one.
const DEPLOY_COOKIE = 'e2e-deploy';
const OUT_OF_CACHE_COOKIE = 'e2e-assets-out-of-cache';
function cookiesOf(req) {
  const jar = new Map();
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const eq = part.indexOf('=');
    if (eq > 0) jar.set(part.slice(0, eq).trim(), part.slice(eq + 1).trim());
  }
  return jar;
}
// The build this request's browser context is served: its latest simulated deploy, else OUT_DIR.
function buildFor(req) {
  return deployDirs[Number(cookiesOf(req).get(DEPLOY_COOKIE)) - 1] ?? OUT_DIR;
}
function assetsOutOfCacheFor(req) {
  return cookiesOf(req).get(OUT_OF_CACHE_COOKIE) === '1';
}

const LIVE_PORT = Number(process.env.E2E_LIVE_PORT ?? 4002);
const API_PORT = Number(process.env.E2E_API_PORT ?? 8787);
// The other sites, for the audits that open them (docs/specs/004-interface-design/optical-alignment.md, "Ink
// audit"). Help and telemetry sit under their basePath on the
// live origin, as the router mounts them; marketing owns "/about" and its root files ("/_next") in production, so it gets its own port.
const SITES = [
  { prefix: '/help', dir: path.join(ROOT, 'apps', 'help', 'out') },
  { prefix: '/telemetry', dir: path.join(ROOT, 'apps', 'telemetry', 'out') },
];
const MARKETING_DIR = path.join(ROOT, 'apps', 'marketing', 'out');
const MARKETING_PORT = Number(process.env.E2E_MARKETING_PORT ?? 3013);
// Two switches for trying the editor as a DIFFERENT deployment would run it,
// beside a stack that is already up:
//   E2E_LIVE_ONLY=1  serve the static editor only, proxying to the api
//                    already listening on E2E_API_PORT (no second worker).
//   E2E_NO_AI=1      answer /api/capabilities with aiEnabled: false, as a
//                    deployment with no AI key does — so the photo import
//                    reads with the in-browser model.
//   E2E_AI_BUDGET_SPENT=1  answer /api/ai/read-notes with 429 `ai_quota`, as a
//                    hosted reader whose free budget is spent does — so the
//                    photo import fails over to the in-browser model.
const LIVE_ONLY = process.env.E2E_LIVE_ONLY === '1';
const NO_AI = process.env.E2E_NO_AI === '1';
const AI_BUDGET_SPENT = process.env.E2E_AI_BUDGET_SPENT === '1';
// E2E_DRIVE=1      the Google Drive mirror e2e (docs/specs/022-drive-mirror/drive-mirror.md, "Testing"): the
// api worker talks OAuth to the fake Google
//                    the test serves (E2E_DRIVE_GOOGLE_PORT). Test values only. Drive needs an
//                    account, so the run also sets E2E_SIGN_IN=1 (playwright.config.ts).
const DRIVE = process.env.E2E_DRIVE === '1';
const DRIVE_GOOGLE_PORT = Number(process.env.E2E_DRIVE_GOOGLE_PORT ?? 8796);
const DRIVE_E2E_VARS = {
  GOOGLE_CLIENT_ID: '123456789012-e2e.apps.googleusercontent.com',
  GOOGLE_CLIENT_SECRET: 'e2e-client-secret',
  DRIVE_TOKEN_KEY: Buffer.alloc(32, 7).toString('base64'),
  GOOGLE_OAUTH_BASE_URL: `http://127.0.0.1:${DRIVE_GOOGLE_PORT}`,
};
//   E2E_SIGN_IN=1    sign-in on, as docs.nu runs it (docs/specs/014-identity/auth-and-guest-access.md
//                    "Deployment modes"), for the account, Drive and workbench runs: email codes are
//                    the one method and land in the outbox (EMAIL_OUTBOX, GET /api/preview/outbox),
//                    and the live origin is sign-in's base URL (APP_BASE_URL), so better-auth's
//                    Origin check and its cookies match the pages the specs open.
const SIGN_IN = process.env.E2E_SIGN_IN === '1';
//   E2E_GUEST_SIG_ENFORCE  guest signatures, as production runs them (docs/specs/003-system-
//                    architecture/e2e-smoke.md "Armed guest signatures"): a usable sign-in secret
//                    signs every guest id and makes owner-scoped routes require the signature, so
//                    every spec seeds through signed guests. On unless set to 0, which leaves the
//                    secret blank (a guest-only host that signs nothing). `=1` also selects the armed
//                    project and its own ports (playwright.config.ts).
const GUEST_SIG_ENFORCE = process.env.E2E_GUEST_SIG_ENFORCE !== '0';
//   E2E_SELF_HOSTED=1  every optional service off, as a self-host that sets none of them runs (docs/specs/003-
//                    system-architecture/e2e-smoke.md "Self-hosted"): the api's optional bindings dropped (R2,
//                    rate limiters, email) and the vars that switch AI, telemetry and web imports on stated blank,
//                    so a developer's apps/api/.dev.vars never turns one on. With E2E_GUEST_SIG_ENFORCE=0 (its
//                    project sets it), sign-in is off too.
const SELF_HOSTED = process.env.E2E_SELF_HOSTED === '1';
const SELF_HOSTED_VARS = {
  AI_API_KEY: '',
  GOOGLE_AI_STUDIO_API_KEY: '',
  OPENAI_API_KEY: '',
  TELEMETRY_ENABLED: '',
  SHEET_IMPORTS: '',
  IMAGES_BY_URL: '',
  ABUSE_REPORT_DOCUMENT_ID: '',
  ABUSE_REPORT_TAB_ID: '',
};
//   E2E_GOOGLE_PORT  with E2E_SIGN_IN=1, sign-in with Google on too, as docs.nu offers it: the api worker
//                    exchanges Google's codes with the fake Google the account specs serve on this port
//                    (e2e/account/google-sign-in.spec.ts). Test values only.
const GOOGLE_PORT = process.env.E2E_GOOGLE_PORT;
const GOOGLE_SIGN_IN = SIGN_IN && Boolean(GOOGLE_PORT);
if (SIGN_IN && !GUEST_SIG_ENFORCE) {
  console.warn('[e2e] E2E_SIGN_IN=1 needs the sign-in secret: guest signatures stay enforced');
}
// A test-only secret (40 characters, over better-auth's 32): it signs this stack's sessions and,
// through its derived guest key, its guest ids. Nothing outside the stack trusts it.
const E2E_AUTH_SECRET = 'e2e-only-better-auth-secret-0123456789ab';
// The vars that decide whether sign-in is on, each stated explicitly so a developer's
// apps/api/.dev.vars never changes the answer: on a guest stack sign-in on would start guest
// documents in This Browser and break the guest specs. APP_BASE_URL stays blank there because
// Miniflare simulates the EMAIL binding, which alone is a sign-in method once a base URL exists.
const IDENTITY_VARS = {
  BETTER_AUTH_SECRET: SIGN_IN || GUEST_SIG_ENFORCE ? E2E_AUTH_SECRET : '',
  BETTER_AUTH_SECRETS: '',
  EMAIL_OUTBOX: SIGN_IN ? '1' : '',
  APP_BASE_URL: SIGN_IN ? `http://localhost:${LIVE_PORT}` : '',
  RESEND_API_KEY: '',
  GOOGLE_AUTH_CLIENT_ID: GOOGLE_SIGN_IN
    ? '123456789012-sign-in-e2e.apps.googleusercontent.com'
    : '',
  GOOGLE_AUTH_CLIENT_SECRET: GOOGLE_SIGN_IN ? 'e2e-sign-in-secret' : '',
  ...(GOOGLE_SIGN_IN ? { GOOGLE_OAUTH_BASE_URL: `http://127.0.0.1:${GOOGLE_PORT}` } : {}),
};
// Each browser context is its own client, as each visitor is behind Cloudflare: the api keys its
// sign-in rate limits on CF-Connecting-IP, and every request here comes from one loopback address,
// so without this the whole suite would share one bucket of 20 sign-in POSTs a minute. A context
// names its address in this cookie (e2e/account/sign-in.ts); the proxy forwards it as the header.
const CLIENT_ADDRESS_COOKIE = 'e2e-client-address';
const IPV4 = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/;

const children = [];
function run(cmd, args, opts = {}) {
  const child = spawn(cmd, args, { stdio: 'inherit', ...opts });
  children.push(child);
  return child;
}
function shutdown(code) {
  for (const dir of deployDirs) rmSync(dir, { recursive: true, force: true });
  for (const c of children) {
    try {
      c.kill('SIGTERM');
    } catch {
      // best effort
    }
  }
  process.exit(code ?? 0);
}
process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

function waitForExit(child) {
  return new Promise((resolve, reject) => {
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`exit ${code}`))));
    child.on('error', reject);
  });
}

async function waitForPort(port, label, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const ok = await new Promise((resolve) => {
      const req = http.request({ host: '127.0.0.1', port, method: 'HEAD', path: '/' }, (res) => {
        res.resume();
        resolve(true);
      });
      req.on('error', () => resolve(false));
      req.end();
    });
    if (ok) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`${label} did not come up on :${port} within ${timeoutMs}ms`);
}

// --- Static file serving with the production rewrites --------------------
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
  // Cloudflare serves it so; streaming compilation needs it.
  '.wasm': 'application/wasm',
  '.map': 'application/json; charset=utf-8',
};

// What production sends for a response: the asset server's caching, then the router's rules.
function cacheControlFor(req, pathname, status, contentType) {
  if (assetsOutOfCacheFor(req) && isBuildAsset(pathname)) {
    return { cacheControl: 'no-store', missing: false };
  }
  if (!CACHE_POLICY) return { cacheControl: ASSET_SERVER_CACHE_CONTROL, missing: false };
  const rule = cacheRule(pathname, status, contentType);
  if (rule === 'no-store') return { cacheControl: HTML_CACHE_CONTROL, missing: false };
  if (rule === 'immutable') return { cacheControl: IMMUTABLE_CACHE_CONTROL, missing: false };
  if (rule === 'missing-asset') return { cacheControl: HTML_CACHE_CONTROL, missing: true };
  return { cacheControl: ASSET_SERVER_CACHE_CONTROL, missing: false };
}

function serveFile(req, res, filePath, pathname) {
  const ext = path.extname(filePath);
  const contentType = MIME[ext] ?? 'application/octet-stream';
  const { size, mtimeMs } = statSync(filePath);
  const etag = `W/"${size}-${Math.floor(mtimeMs)}"`;
  const headers = {
    'Content-Type': contentType,
    ETag: etag,
    'Cache-Control': cacheControlFor(req, pathname, 200, contentType).cacheControl,
    ...(contentType.startsWith('text/html')
      ? { 'Content-Security-Policy': TRUSTED_TYPES_CSP }
      : {}),
  };
  if (req.headers['if-none-match'] === etag) {
    res.writeHead(304, headers);
    res.end();
    return;
  }
  sendFile(req, res, 200, headers, filePath);
}

// A file's body as Cloudflare sends it: compressed in the encoding the request allows, else as it is.
function sendFile(req, res, status, headers, filePath) {
  const encoding = isCompressible(headers['Content-Type'])
    ? pickEncoding(req.headers['accept-encoding'])
    : null;
  if (!encoding) {
    res.writeHead(status, headers);
    createReadStream(filePath).pipe(res);
    return;
  }
  res.writeHead(status, { ...headers, 'Content-Encoding': encoding });
  res.end(compressedFile(filePath, encoding));
}

// A missing file: the site's HTML 404 page, as Cloudflare's `not_found_handling = "404-page"`
// answers, unless the router's rules make a missing build asset a plain-text 404.
function serveNotFound(req, res, pathname, notFoundPage) {
  const html = 'text/html; charset=utf-8';
  const { cacheControl, missing } = cacheControlFor(req, pathname, 404, html);
  if (missing || !notFoundPage || !existsSync(notFoundPage)) {
    res.writeHead(404, {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': cacheControl,
      'X-Content-Type-Options': 'nosniff',
    });
    res.end('Not found');
    return;
  }
  const headers = {
    'Content-Type': html,
    'Cache-Control': cacheControl,
    'Content-Security-Policy': TRUSTED_TYPES_CSP,
  };
  sendFile(req, res, 404, headers, notFoundPage);
}

// A deploy, simulated: a copy of the build a context is served whose chunk files are renamed,
// every reference to them rewritten, and the copy served to that context from now on. The old
// names are gone for it, exactly as after a real deploy, while a page the browser kept still
// names them.
const TEXT_FILES = new Set(['.html', '.txt', '.js', '.css', '.json', '.map']);
function filesUnder(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name);
    if (statSync(p).isDirectory()) filesUnder(p, out);
    else out.push(p);
  }
  return out;
}
function simulateDeploy(from) {
  const next = mkdtempSync(path.join(tmpdir(), 'livedoc-e2e-deploy-'));
  const n = deployDirs.push(next);
  cpSync(from, next, { recursive: true });
  const renames = new Map();
  for (const file of filesUnder(path.join(next, '_next', 'static', 'chunks'))) {
    const ext = path.extname(file);
    const name = path.basename(file);
    const renamed = `${name.slice(0, -ext.length)}-d${n}${ext}`;
    renames.set(name, renamed);
    renameSync(file, path.join(path.dirname(file), renamed));
  }
  for (const file of filesUnder(next)) {
    if (!TEXT_FILES.has(path.extname(file))) continue;
    const text = readFileSync(file, 'utf8');
    const rewritten = renameChunkReferences(text, renames);
    if (rewritten !== text) writeFileSync(file, rewritten);
  }
  console.log(`[e2e] simulated deploy ${n}: ${renames.size} chunks renamed, serving ${next}`);
  return n;
}

// Resolve a request path to a file in out/, mirroring the live worker
// (apps/live/src/worker.ts) + the static export's file layout.
function resolveStatic(pathname, out) {
  // The build references assets as `/live/_next/*` (assetPrefix); the
  // files live at out/_next/*.
  let p = pathname.startsWith('/live/') ? pathname.slice('/live'.length) : pathname;
  // /document and everything under it share one placeholder HTML.
  if (p === '/document' || p.startsWith('/document/')) p = '/document/placeholder';
  // So does every form link, /form/<code> (apps/live/lib/form-path.ts, as the live worker rewrites it): without this
  // the stack answered a published form's link with the 404 page, so no spec could open one.
  if (p === '/form' || p.startsWith('/form/')) p = '/form/placeholder';
  // So does every place inside a workspace frame, as the live worker serves them (lib/workbench/workbench-frame-path.ts).
  if (isWorkspaceFramePath(p)) p = WORKSPACE_FRAME_PAGE;
  if (p === '/') p = '/index';
  const candidates = [
    path.join(out, p), // exact file (assets)
    path.join(out, `${p}.html`), // clean route → new.html
    path.join(out, p, 'index.html'),
  ];
  for (const c of candidates) {
    if (existsSync(c) && statSync(c).isFile()) return c;
  }
  return null;
}

// A basePath site's file for a request under its prefix, or null. A missing build is not an
// error here: only the audits need these sites, and they fail loudly on the 404.
function resolveSite(pathname) {
  for (const site of SITES) {
    if (pathname !== site.prefix && !pathname.startsWith(`${site.prefix}/`)) continue;
    const p = pathname.slice(site.prefix.length) || '/';
    return resolveIn(site.dir, p === '/' ? '/index' : p) ?? { notFound: site.dir };
  }
  return null;
}

// A clean-route static file in `dir`: the exact file, `<p>.html`, or `<p>/index.html`.
function resolveIn(dir, p) {
  for (const c of [
    path.join(dir, p),
    path.join(dir, `${p}.html`),
    path.join(dir, p, 'index.html'),
  ]) {
    if (existsSync(c) && statSync(c).isFile()) return c;
  }
  return null;
}

// The client address a request's browser context named (CLIENT_ADDRESS_COOKIE), as Cloudflare's
// CF-Connecting-IP; nothing when it named none or the request already carries the header.
function clientAddressHeader(req) {
  if (req.headers['cf-connecting-ip']) return {};
  const address = cookiesOf(req).get(CLIENT_ADDRESS_COOKIE);
  return address && IPV4.test(address) ? { 'cf-connecting-ip': address } : {};
}

// Every header passes both ways untouched, as the router passes them: `Cookie` and `Origin` reach
// better-auth (its session and its Origin check), and its `Set-Cookie` lands the session cookie on
// the live origin the pages run on.
function proxyApi(req, res) {
  const proxyReq = http.request(
    {
      host: '127.0.0.1',
      port: API_PORT,
      method: req.method,
      path: req.url,
      headers: { ...req.headers, ...clientAddressHeader(req) },
      // A fresh connection per request: a kept-alive one the api closes after its idle timeout can close under a
      // request written into it, which then fails unsent (docs/specs/003-system-architecture/e2e-smoke.md "The api
      // worker"). On loopback a connection costs next to nothing.
      agent: false,
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode ?? 502, proxyRes.headers);
      proxyRes.pipe(res);
    },
  );
  proxyReq.on('error', () => {
    res.writeHead(502, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'api_unreachable' }));
  });
  req.pipe(proxyReq);
}

// The realtime room is a WebSocket on /api/documents/<id>/ws. Production routes
// the upgrade through the router like any other /api request; without this the
// browser's socket was never answered here, so no e2e test could see a room op.
// Relays the raw upgrade to the api worker and pipes both directions.
function proxyApiUpgrade(req, socket, head) {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  if (!pathname.startsWith('/api/')) {
    socket.destroy();
    return;
  }
  const upstream = net.connect(API_PORT, '127.0.0.1', () => {
    const headerLines = [];
    for (let i = 0; i < req.rawHeaders.length; i += 2) {
      headerLines.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
    }
    upstream.write(
      `${req.method} ${req.url} HTTP/${req.httpVersion}\r\n${headerLines.join('\r\n')}\r\n\r\n`,
    );
    if (head.length > 0) upstream.write(head);
    socket.pipe(upstream).pipe(socket);
  });
  upstream.on('error', () => socket.destroy());
  socket.on('error', () => upstream.destroy());
}

function startLiveServer() {
  const server = http.createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const liveOut = buildFor(req);
    if (NO_AI && pathname === '/api/capabilities') {
      // Everything else about the real answer stands; only the AI is off.
      http
        .get({ host: '127.0.0.1', port: API_PORT, path: '/api/capabilities' }, (up) => {
          let body = '';
          up.on('data', (c) => (body += c));
          up.on('end', () => {
            let caps = {};
            try {
              caps = JSON.parse(body);
            } catch {
              /* the api answered something else: report AI off regardless */
            }
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ...caps, aiEnabled: false }));
          });
        })
        .on('error', () => {
          res.writeHead(502, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'api_unreachable' }));
        });
      return;
    }
    if (AI_BUDGET_SPENT && pathname === '/api/ai/read-notes') {
      // Drain the body first, as a real server would, then refuse for quota.
      req.resume();
      req.on('end', () => {
        res.writeHead(429, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'ai_quota' }));
      });
      return;
    }
    if (pathname === '/__e2e/assets-out-of-cache' && req.method === 'POST') {
      res.writeHead(204, {
        'Cache-Control': 'no-store',
        'Set-Cookie': `${OUT_OF_CACHE_COOKIE}=1; Path=/; SameSite=Lax`,
      });
      res.end();
      return;
    }
    if (pathname === '/__e2e/deploy' && req.method === 'POST') {
      const deploy = simulateDeploy(liveOut);
      res.writeHead(200, {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
        'Set-Cookie': [
          `${DEPLOY_COOKIE}=${deploy}; Path=/; SameSite=Lax`,
          `${OUT_OF_CACHE_COOKIE}=; Path=/; SameSite=Lax; Max-Age=0`,
        ],
      });
      res.end(JSON.stringify({ deploy }));
      return;
    }
    if (pathname === '/api' || pathname.startsWith('/api/')) return proxyApi(req, res);
    // Match the worker's /explorer → Home redirect, from the same constant.
    if (pathname === '/explorer' || pathname === '/explorer/') {
      res.writeHead(302, { Location: EXPLORER_LANDING_PATH });
      res.end();
      return;
    }
    // And its front door: `/` lands on Home, query kept.
    if (pathname === '/') {
      const search = new URL(req.url, 'http://localhost').search;
      res.writeHead(302, { Location: `${EXPLORER_LANDING_PATH}${search}` });
      res.end();
      return;
    }
    // Cloudflare's assets layer (`html_handling` defaults to
    // "auto-trailing-slash") answers `/new/` — whose file is `new.html`, not
    // `new/index.html` — with a redirect to `/new`, query intact. Without
    // this the stack answered 404, the page recovered client-side without its
    // query string, and `?truth=1` typed on `/new/` armed nothing.
    const bare = pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : null;
    if (bare && !bare.startsWith('/document') && existsSync(path.join(liveOut, `${bare}.html`))) {
      const search = new URL(req.url, 'http://localhost').search;
      res.writeHead(307, { Location: `${bare}${search}` });
      res.end();
      return;
    }
    const site = resolveSite(pathname);
    if (typeof site === 'string') return serveFile(req, res, site, pathname);
    if (site) {
      console.warn(`[e2e] ${pathname}: no build at ${site.notFound}`);
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end(`Not built: ${site.notFound}`);
      return;
    }
    const file = resolveStatic(pathname, liveOut);
    if (file) return serveFile(req, res, file, pathname);
    serveNotFound(req, res, pathname, path.join(liveOut, '404.html'));
  });
  server.on('upgrade', proxyApiUpgrade);
  server.listen(LIVE_PORT, () => console.log(`[e2e] live static server on :${LIVE_PORT}`));
  startMarketingServer();
}

// Marketing on its own port, clean routes, the same caching as production. Absent build: a logged 404.
function startMarketingServer() {
  if (!existsSync(MARKETING_DIR)) {
    console.warn(`[e2e] marketing not built (${MARKETING_DIR}); :${MARKETING_PORT} answers 404`);
  }
  const server = http.createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    const p = pathname === '/' ? '/index' : pathname.replace(/\/$/, '');
    const file = existsSync(MARKETING_DIR) ? resolveIn(MARKETING_DIR, p) : null;
    if (file) return serveFile(req, res, file, pathname);
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(existsSync(MARKETING_DIR) ? 'Not found' : `Not built: ${MARKETING_DIR}`);
  });
  server.listen(MARKETING_PORT, () =>
    console.log(`[e2e] marketing static server on :${MARKETING_PORT}`),
  );
}

// --- Boot ---------------------------------------------------------------
async function main() {
  if (!existsSync(OUT_DIR)) {
    console.error(`[e2e] ${OUT_DIR} missing — run \`pnpm --filter @livedoc/live build\` first`);
    process.exit(1);
  }
  if (LIVE_ONLY) {
    console.log(
      `[e2e] static editor only, proxying to the api on :${API_PORT}${NO_AI ? ', AI reported off' : ''}${AI_BUDGET_SPENT ? ', AI budget spent' : ''}`,
    );
    startLiveServer();
    return;
  }
  console.log('[e2e] applying local D1 migrations…');
  await waitForExit(
    run('pnpm', ['--filter', '@livedoc/api', 'run', 'db:migrate:local'], { cwd: ROOT }),
  );
  console.log(
    `[e2e] starting api worker (sign-in ${SIGN_IN ? 'on, codes in the outbox' : 'off'}, guest signatures ${IDENTITY_VARS.BETTER_AUTH_SECRET ? 'enforced' : 'off'}${SELF_HOSTED ? ', every optional service off' : ''})…`,
  );
  // On Miniflare directly, not `wrangler dev`: its dev proxy drops a POST that meets a closing kept-alive connection
  // (scripts/e2e-api.mjs). The flags are `wrangler dev`'s.
  run(
    'node',
    [
      path.join(ROOT, 'scripts', 'e2e-api.mjs'),
      '--port',
      String(API_PORT),
      // Production's origin allow-list lives in wrangler.toml [vars], which
      // the local worker reads too; it would 403 every AI call from this
      // localhost editor. Blank it, as `pnpm dev` does (docs/specs/007-editor/ai-assistance.md).
      '--var',
      'AI_ALLOWED_ORIGINS:',
      // Insert > Image > By URL drawn, as docs.nu draws it; a journey answers its fetches itself, so the stack never
      // reaches the web (docs/specs/009-elements/images.md "A picture by its address").
      '--var',
      'IMAGES_BY_URL:on',
      // Help > Report abuse drawn, as docs.nu draws it; no such board here, so every report is stored and the form says
      // so (docs/specs/016-platform/abuse-reports.md "Filing" step 6).
      '--var',
      'ABUSE_REPORT_DOCUMENT_ID:e2e-abuse-reports',
      '--var',
      'ABUSE_REPORT_TAB_ID:e2e-abuse-board',
      ...(DRIVE ? Object.entries(DRIVE_E2E_VARS).flatMap(([k, v]) => ['--var', `${k}:${v}`]) : []),
      // Sign-in and guest signatures (IDENTITY_VARS above), as production decides them.
      ...Object.entries(IDENTITY_VARS).flatMap(([k, v]) => ['--var', `${k}:${v}`]),
      ...(SELF_HOSTED
        ? [
            '--without-optional',
            ...Object.entries(SELF_HOSTED_VARS).flatMap(([k, v]) => ['--var', `${k}:${v}`]),
          ]
        : []),
    ],
    {
      cwd: ROOT,
    },
  );
  await waitForPort(API_PORT, 'api worker');
  console.log('[e2e] api worker up; starting live static server…');
  startLiveServer();
}

main().catch((err) => {
  console.error('[e2e] stack failed:', err);
  shutdown(1);
});
