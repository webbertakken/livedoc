import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handleDocuments } from './documents';
import { makeTestRouteContext } from './test-route-context';
import { sqliteD1 } from '../test-sqlite-d1';
import type { Env } from '../types';

// docs/specs/006-document/document-storage.md D16: a create whose room fails answers 503 room_unavailable, keeps
// nothing, and logs the id it was making with the platform's reference (card 79's shape: the runtime's
// `internal error; reference = <id>` on the room's create call, from a CLI create).

const PLATFORM_ERROR = vi.hoisted(() => 'internal error; reference = 6uhjjqi968d1vjsdv8brjjpa');

let error: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  error = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => vi.restoreAllMocks());

// The room's create call fails on the platform's side; its other calls and its purge answer as usual.
vi.mock('../document-room/document-rpc', async (actual) => {
  const real = await actual<typeof import('../document-room/document-rpc')>();
  return {
    ...real,
    documentRpc: (...args: Parameters<typeof real.documentRpc>) => ({
      ...real.documentRpc(...args),
      create: async () => {
        throw new Error(PLATFORM_ERROR);
      },
    }),
  };
});

// Every room the test purges, by id.
function purgeRecorder(env: Env) {
  const purged: string[] = [];
  env.DOCUMENT_ROOM = {
    idFromName: (name: string) => ({ name, toString: () => name }),
    get: (id: { name: string }) => ({
      fetch: async () => {
        purged.push(id.name);
        return new Response(null, { status: 204 });
      },
    }),
  } as unknown as Env['DOCUMENT_ROOM'];
  return purged;
}

describe('a create whose room fails', () => {
  it('answers 503 room_unavailable, keeps nothing, and logs the id it was making', async () => {
    const db = sqliteD1();
    const purged = purgeRecorder(db.env);
    const res = await handleDocuments(
      makeTestRouteContext('POST', '/api/documents', {
        env: db.env,
        owner: 'owner',
        body: { id: 'made-by-cli', name: 'From the CLI', tabs: [] },
      }),
    );
    expect(res.status).toBe(503);
    expect(res.headers.get('Retry-After')).toBe('5');
    expect(await res.json()).toMatchObject({ error: 'room_unavailable' });
    expect(purged).toEqual(['made-by-cli']);
    expect(
      db.sql.prepare("SELECT COUNT(*) AS n FROM documents WHERE id = 'made-by-cli'").get()!.n,
    ).toBe(0);
    expect(error).toHaveBeenCalledWith(
      '[room-route] failed id=made-by-cli path=/api/documents error=Error retryable=false overloaded=false',
      expect.objectContaining({ message: PLATFORM_ERROR }),
    );
  });
});
