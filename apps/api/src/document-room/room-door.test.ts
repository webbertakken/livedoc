import { describe, expect, it, vi } from 'vitest';
import { ownerIdentity, roomNetwork, tabSeed } from '../test-room-network';
import { loseAnswers } from '../test-lost-answers';
import type { Env } from '../types';
import { documentRoom } from './document-client';
import { NO_ONE_IDENTITY, type RouteIdentity } from './document-route';
import { askedAtDoor, nameDoor } from './room-door';

// docs/specs/016-platform/written-rows.md "Time awake".

const ZOE: RouteIdentity = { ...NO_ONE_IDENTITY, owner: 'user_1', accountEmail: 'zoë@例.nl' };
const FORGED = {
  'X-Room-Door': 'route',
  'X-Room-Identity': encodeURIComponent(JSON.stringify(ZOE)),
};

/** A room that only listens: an RPC would find nothing to call. */
function listening() {
  const heard: Request[] = [];
  const env = {
    DOCUMENT_ROOM: {
      idFromName: (name: string) => name,
      get: () => ({
        fetch: async (input: Request | string, init?: RequestInit) => {
          heard.push(input instanceof Request ? input : new Request(input, init));
          return new Response('ok');
        },
      }),
    },
  } as unknown as Env;
  return { room: documentRoom(env, 'd'), heard };
}

describe('a door of the room', () => {
  it.each(['route', 'image', 'respondToForm'] as const)('%s is asked by fetch', async (door) => {
    const { room, heard } = listening();
    const request = new Request('https://docs.nu/api/documents/d/tabs/t', {
      method: 'PUT',
      body: '{"a":1}',
      headers: { ETag: '"1"' },
    });

    await room[door](request, ZOE);

    const asked = askedAtDoor(heard[0]!)!;
    expect(asked).toMatchObject({ door, identity: ZOE });
    expect([asked.request.method, asked.request.url]).toEqual(['PUT', request.url]);
    expect(await asked.request.text()).toBe('{"a":1}');
    // Handlers see what the visitor sent, and nothing about who he is that they could pass on.
    expect([...asked.request.headers.keys()].filter((name) => name.startsWith('x-room'))).toEqual(
      [],
    );
    expect(asked.request.headers.get('ETag')).toBe('"1"');
    expect(heard[0]!.redirect).toBe('manual');
  });

  it('is never opened by a visitor who names it himself', async () => {
    const { room, heard } = listening();
    await room.fetch(new Request('https://docs.nu/api/documents/d/ws', { headers: FORGED }));
    await room.fetch('https://room/broadcast', { method: 'POST', headers: FORGED });
    await room.route(new Request('https://docs.nu/', { headers: FORGED }), NO_ONE_IDENTITY);

    const asked = heard.map((request) => askedAtDoor(request)?.identity ?? null);
    expect(asked).toEqual([null, null, NO_ONE_IDENTITY]);
  });

  it('answers nobody who is not named, and at no door it does not have', () => {
    const at = (headers: Record<string, string>) => new Request('https://docs.nu/', { headers });
    expect(askedAtDoor(at({}))).toBeNull();
    expect(() => askedAtDoor(at({ 'X-Room-Door': 'route' }))).toThrow('nobody named');
    expect(() => askedAtDoor(at({ ...FORGED, 'X-Room-Door': 'purge' }))).toThrow('no room door');
  });

  it('answers from the room itself, as the one who asks', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => {});
    const net = roomNetwork(['d']);
    await documentRoom(net.env, 'd').create(tabSeed([{ id: 't' }]));
    const read = (identity: RouteIdentity) =>
      documentRoom(net.env, 'd').route(
        new Request('https://docs.nu/api/documents/d/tabs/t'),
        identity,
      );
    expect((await read(ownerIdentity())).status).toBe(200);
    expect((await read(NO_ONE_IDENTITY)).status).not.toBe(200);
  });

  // docs/specs/015-api/api.md "A read asks once more": in a document's room too.
  it('answers though D1 lost the answer to each of its reads once', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const net = roomNetwork(['d']);
    await documentRoom(net.env, 'd').create(tabSeed([{ id: 't' }]));
    const { asked } = loseAnswers(net.env, /^\s*SELECT/);
    const answer = await documentRoom(net.env, 'd').route(
      new Request('https://docs.nu/api/documents/d/tabs/t'),
      ownerIdentity(),
    );
    expect(answer.status).toBe(200);
    expect(asked).not.toEqual([]);
    expect(asked).toHaveLength(new Set(asked).size * 2);
  });
});

describe('naming a door', () => {
  it('takes a name off again', () => {
    const headers = new Headers(FORGED);
    nameDoor(headers, null);
    expect([...headers.keys()]).toEqual([]);
  });
});
