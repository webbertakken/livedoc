import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AccessLevel } from '@livedoc/api-schema';
import { base64OfBytes, Body, TextDocumentState } from '@livedoc/text-documents';
import { ROOM_GATHERS_MS } from '../live-tabs/gathered-updates';
import { ownerIdentity, roomNetwork, tabSeed } from '../test-room-network';
import { ROOM_RESTS_MS } from '../written-rows/room-rows';
import { typing } from '../written-rows/test-visitors';

// docs/specs/016-platform/written-rows.md "What a room gathers", in a real room on SQLite.

const NOW = Date.UTC(2026, 11, 24, 12);

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  for (const level of ['info', 'warn', 'log', 'error'] as const)
    vi.spyOn(console, level).mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

type Frame = { kind: string; ref?: number; seq?: number; op?: { kind: string; update?: string } };

async function room() {
  const net = roomNetwork(['d']);
  const seed = tabSeed([{ id: 't', extra: { kind: 'text-document' } }]);
  const { documentRoom } = await import('./document-client');
  await documentRoom(net.env, 'd').create(seed);
  const handle = net.room('d');
  const seat = (level: AccessLevel, name: string) => {
    let attachment: unknown = null;
    const heard: Frame[] = [];
    const ws = {
      send: (frame: string) => void heard.push(JSON.parse(frame) as Frame),
      close: () => {},
      serializeAttachment: (value: unknown) => void (attachment = structuredClone(value)),
      deserializeAttachment: () => attachment,
    } as unknown as WebSocket;
    const none = null;
    handle.room.acceptSession(ws, level, false, none, none, false, none, none, none, name, 'd');
    const say = (frame: unknown) => handle.room.webSocketMessage(ws, JSON.stringify(frame));
    say({ kind: 'hello', participant: { id: name, name, color: '#123456' } });
    return {
      heard,
      type: (update: Uint8Array, ref: number) =>
        say({
          kind: 'op',
          ref,
          op: { kind: 'text-document', tabId: 't', update: base64OfBytes(update) },
        }),
      confirmed: () => heard.filter((f) => f.kind === 'cursor' && f.ref !== undefined),
      received: () => heard.filter((f) => f.kind === 'op' && f.op?.kind === 'text-document'),
    };
  };
  const rows = () =>
    Number(handle.sql.prepare('SELECT COUNT(*) AS n FROM text_document_updates').get()!.n);
  return { net, handle, seat, rows, rowsAtStart: rows() };
}

const settle = () => vi.advanceTimersByTimeAsync(0);

describe('a room gathers what is typed', () => {
  it('relays each at once, stores them as one row, and confirms each after it', async () => {
    const { seat, rows, rowsAtStart } = await room();
    const [ann, bea] = [seat('edit', 'ann'), seat('edit', 'bea')];
    const updates = typing('W', 'Wo', 'Wor', 'Word');

    updates.forEach((update, i) => ann.type(update, i + 1));
    await settle();

    expect(bea.received()).toHaveLength(updates.length);
    expect(rows()).toBe(rowsAtStart);
    expect(ann.confirmed()).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(ROOM_GATHERS_MS);

    expect(rows()).toBe(rowsAtStart + 1);
    expect(ann.confirmed().map((f) => f.ref)).toEqual(updates.map((_, i) => i + 1));
  });

  it('answers a read with what was relayed a moment before', async () => {
    const { seat, net } = await room();
    const ann = seat('edit', 'ann');
    for (const [i, update] of typing('Just typed').entries()) ann.type(update, i + 1);
    await settle();

    const { documentRoom } = await import('./document-client');
    const request = new Request('https://docs.test/api/documents/d/text-documents/t/state');
    const answer = await documentRoom(net.env, 'd').route(request, ownerIdentity());

    const state = new Uint8Array(await answer.arrayBuffer());
    expect(TextDocumentState.paragraphs(TextDocumentState.load([state]))).toEqual(
      Body.of('Just typed'),
    );
    expect(ann.confirmed().length).toBeGreaterThan(0);
  });

  it('stores nothing for an update that changes nothing, and confirms it', async () => {
    const { seat, rows, rowsAtStart, handle } = await room();
    const [ann, bea] = [seat('edit', 'ann'), seat('edit', 'bea')];
    await vi.advanceTimersByTimeAsync(20_000);
    const before = handle.storageWrites();

    for (let i = 1; i <= 100; i++) ann.type(Uint8Array.of(0, 0), i);
    await vi.advanceTimersByTimeAsync(ROOM_GATHERS_MS);

    expect(ann.confirmed()).toHaveLength(100);
    expect(bea.received()).toHaveLength(0);
    expect(rows()).toBe(rowsAtStart);
    expect(handle.storageWrites()).toBe(before);
  });

  it('confirms nothing it could not store', async () => {
    const { seat, handle } = await room();
    const ann = seat('edit', 'ann');
    const [update] = typing('Lost?');
    ann.type(update!, 1);
    await settle();
    handle.sql.exec('DROP TABLE text_document_updates');

    await vi.advanceTimersByTimeAsync(ROOM_GATHERS_MS);

    expect(ann.confirmed()).toHaveLength(0);
  });

  it('keeps its order in one row for many ops, and no seq is given twice after it stopped', async () => {
    const { seat, handle } = await room();
    const ann = seat('edit', 'ann');
    const order = () => handle.kv.get('order-state') as { seq: number };
    await vi.advanceTimersByTimeAsync(20_000);
    const before = handle.storageWrites();
    for (const [i, update] of typing('a', 'ab', 'abc').entries()) ann.type(update, i + 1);
    await settle();
    // Its order and whose the page's id is, each once, and nothing else yet.
    expect(handle.storageWrites() - before).toBe(2);
    const last = Math.max(...ann.heard.map((f) => f.seq ?? 0), handle.room.seq);
    expect(order().seq).toBeGreaterThan(last);

    const stopped = handle.wake();
    await settle();
    expect(stopped.seq).toBeGreaterThan(last);

    await vi.advanceTimersByTimeAsync(5_000);
    expect(order().seq).toBe(handle.room.seq);
  });

  it('writes nothing when asked for a document that is not there', async () => {
    const net = roomNetwork([], { lazy: true });
    const { documentRoom } = await import('./document-client');
    const request = new Request('https://docs.test/api/documents/nobody');
    const answer = await documentRoom(net.env, 'nobody').route(request, ownerIdentity());
    expect(answer.status).toBe(404);
    const { room, storageWrites } = net.room('nobody');
    room.rows.stir();
    await vi.advanceTimersByTimeAsync(ROOM_RESTS_MS);
    expect(storageWrites()).toBe(0);
  });

  it('sets its alarm once while typing goes on', async () => {
    const { seat, handle } = await room();
    const ann = seat('edit', 'ann');
    const alarms: number[] = [];
    const setAlarm = handle.storage.setAlarm;
    handle.storage.setAlarm = async (at: number) => {
      alarms.push(at);
      await setAlarm(at);
    };
    for (const [i, update] of typing('a', 'ab', 'abc', 'abcd', 'abcde').entries()) {
      ann.type(update, i + 1);
      await vi.advanceTimersByTimeAsync(ROOM_GATHERS_MS + 10);
    }
    expect(alarms.length).toBeLessThanOrEqual(1);
  });
});
