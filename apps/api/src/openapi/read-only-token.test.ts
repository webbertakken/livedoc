import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CORS_HEADERS } from '../responses';
import type { Env } from '../types';
import { instantiate, PROBE_METHODS } from './dispatch-probe';
import { ROUTE_MANIFEST, type RouteSpec } from './manifest';

// The read-only rule over the whole published surface (docs/specs/015-api/public-api-and-tokens.md §3.4): what is not
// a read is a write. Walked from the manifest, which route-parity.test.ts pins to the real dispatch, so a new route or
// a new method is held here without a test of its own.

const { caller, reached } = vi.hoisted(() => ({
  caller: { readOnly: true },
  reached: { storage: false },
}));
vi.mock('../db', async (original) => ({
  ...(await original<typeof import('../db')>()),
  resolveApiToken: async () => ({ ownerId: 'acct_owner', tokenId: 'tok-1', ...caller }),
}));
vi.mock('../auth/session-token', () => ({
  getAccountSession: async () => ({
    accountId: 'acct_owner',
    email: null,
    emailVerified: false,
    authTime: null,
  }),
}));
vi.mock('../auth/account-gate', () => ({ requireAccount: async () => null }));

import worker from '../index';

const READS = ['GET', 'HEAD'];
const TOKEN = { Authorization: `Bearer livedoc_${'a'.repeat(40)}` };
const SESSION = { Authorization: 'Bearer a-session' };
const GUEST = { 'X-Owner-Id': 'guest-1' };

/** The asks a read-only token may still make, each of which writes nothing of its owner's content. */
const STILL_ALLOWED = new Set([
  'DELETE /tokens/current',
  'POST /workbench/tickets',
  'POST /workbench/pairing-requests',
]);

const writes = ROUTE_MANIFEST.filter((route) => !READS.includes(route.method));
const patches = writes.filter((route) => route.method === 'PATCH');
const show = (route: Pick<RouteSpec, 'method' | 'path'>) => `${route.method} ${route.path}`;

// Storage that only says it was reached: a request that gets this far passed the front door.
const storage = new Proxy(
  {},
  {
    get() {
      reached.storage = true;
      throw new Error('storage reached');
    },
  },
);
const env = (over: Partial<Env> = {}): Env => ({ DB: storage, ...over }) as unknown as Env;

function ask(
  method: string,
  template: string,
  headers: Record<string, string>,
  over: Partial<Env> = {},
): Promise<Response> {
  const url = `https://api.test/api/${instantiate(template).join('/')}`;
  return worker.fetch(new Request(url, { method, headers }), env(over));
}

beforeEach(() => {
  caller.readOnly = true;
  reached.storage = false;
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

describe('a read-only token on every published route', () => {
  it('is refused on every route that is not a read', async () => {
    const reachedRoutes: string[] = [];
    for (const route of writes) {
      if (STILL_ALLOWED.has(show(route))) continue;
      const res = await ask(route.method, route.path, TOKEN);
      const refused = res.status === 403 && (await res.text()).includes('"read_only_token"');
      if (!refused || reached.storage) reachedRoutes.push(show(route));
      reached.storage = false;
    }
    expect(writes.length).toBeGreaterThan(100);
    expect(reachedRoutes).toEqual([]);
  });

  it('is refused for a method no route names yet', async () => {
    for (const method of ['MERGE', 'QUERY', 'patch']) {
      const res = await ask(method, '/documents/{id}', TOKEN);
      expect(res.status, method).toBe(403);
      expect(await res.json(), method).toEqual({ error: 'read_only_token' });
    }
  });

  it('names only published routes as still allowed', () => {
    const published = new Set(ROUTE_MANIFEST.map(show));
    expect([...STILL_ALLOWED].filter((route) => !published.has(route))).toEqual([]);
  });
});

describe('a PATCH route', () => {
  it('is published by the redaction codes and the custom stamps', () => {
    expect(patches.map(show)).toEqual(
      expect.arrayContaining([
        'PATCH /redaction-codes/{id}',
        'PATCH /custom-stamps/{id}',
        'PATCH /custom-stamps/categories/{category}',
      ]),
    );
  });

  it.each(patches.map((route) => [show(route), route] as const))(
    '%s lets a full token, a session and a guest reach it',
    async (_name, route) => {
      caller.readOnly = false;
      for (const headers of [TOKEN, SESSION, GUEST]) {
        const res = await ask(route.method, route.path, headers);
        expect(res.status).not.toBe(403);
        expect(res.status).not.toBe(404);
      }
    },
  );

  it.each(patches.map((route) => [show(route), route] as const))(
    '%s spends the write budget and meets the outer body cap',
    async (_name, route) => {
      caller.readOnly = false;
      const limit = vi.fn(async () => ({ success: false }));
      const limited = await ask(route.method, route.path, TOKEN, {
        WRITE_RATE_LIMITER: { limit } as unknown as Env['WRITE_RATE_LIMITER'],
      });
      expect(limited.status).toBe(429);
      expect(limit).toHaveBeenCalledWith({ key: 'token:tok-1' });

      const oversized = await ask(route.method, route.path, {
        ...TOKEN,
        'Content-Length': String(1024 ** 3),
      });
      expect(oversized.status).toBe(413);
      expect(reached.storage).toBe(false);
    },
  );
});

describe('the preflight answer', () => {
  it('allows every method a published route takes', () => {
    const allowed = CORS_HEADERS['Access-Control-Allow-Methods'].split(', ');
    const taken = new Set(ROUTE_MANIFEST.map((route) => route.method));
    expect([...taken].filter((method) => !allowed.includes(method))).toEqual([]);
    expect(PROBE_METHODS).toEqual(expect.arrayContaining([...taken]));
  });
});
