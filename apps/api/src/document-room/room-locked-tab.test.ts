import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AccessLevel } from '@livedoc/api-schema';
import { base64OfBytes } from '@livedoc/text-documents';
import { LOCK_SETTLES_MS } from '../live-tabs/room-live-tabs';
import { ownerIdentity, roomNetwork, tabSeed } from '../test-room-network';
import { typing } from '../written-rows/test-visitors';

// docs/specs/006-document/locked-tabs.md "Somebody who is typing", in a real room on SQLite: the save that locks a text
// document ends its writing for everyone, but for what was on its way.

beforeEach(() => {
  vi.useFakeTimers({ now: Date.UTC(2026, 11, 26, 12) });
  for (const level of ['info', 'warn', 'log', 'error'] as const)
    vi.spyOn(console, level).mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

type Frame = { kind: string; op?: { kind: string; name?: string } };

async function room() {
  const net = roomNetwork(['d']);
  const { documentRoom } = await import('./document-client');
  await documentRoom(net.env, 'd').create(tabSeed([{ id: 't', extra: { kind: 'text-document' } }]));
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
    handle.room.acceptSession(ws, level, false, null, null, false, null, null, null, name, 'd');
    const say = (frame: unknown) => handle.room.webSocketMessage(ws, JSON.stringify(frame));
    say({ kind: 'hello', participant: { id: name, name, color: '#123456' } });
    return {
      type: (update: Uint8Array) =>
        say({
          kind: 'op',
          op: { kind: 'text-document', tabId: 't', update: base64OfBytes(update) },
        }),
      received: () => heard.filter((f) => f.op?.kind === 'text-document').length,
      refusals: () =>
        heard.flatMap((f) => (f.op?.kind === 'text-document-refused' ? f.op.name : [])),
    };
  };
  const save = async (locked: boolean) => {
    const answer = await documentRoom(net.env, 'd').route(
      new Request('https://docs.test/api/documents/d/tabs/t', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: 't', name: 'T', kind: 'text-document', elements: [], locked }),
      }),
      ownerIdentity(),
    );
    expect(answer.status).toBe(200);
  };
  return { seat, save };
}

const settle = () => vi.advanceTimersByTimeAsync(0);

describe('a text document locked while somebody types', () => {
  it('takes their last words, then refuses and tells them, until it is unlocked', async () => {
    const { seat, save } = await room();
    const [ann, bea] = [seat('edit', 'ann'), seat('edit', 'bea')];
    const [first, onItsWay, late, after] = typing('W', 'Wo', 'Wor', 'Word');
    ann.type(first!);
    await settle();
    await save(true);

    ann.type(onItsWay!);
    await settle();
    expect(bea.received()).toBe(2);
    expect(ann.refusals()).toEqual([]);

    await vi.advanceTimersByTimeAsync(LOCK_SETTLES_MS);
    ann.type(late!);
    await settle();
    expect(bea.received()).toBe(2);
    expect(ann.refusals()).toEqual(['tab_locked']);

    await save(false);
    ann.type(late!);
    ann.type(after!);
    await settle();
    expect(bea.received()).toBe(4);
  });

  it('is not opened again by a save that finds it locked', async () => {
    const { seat, save } = await room();
    const ann = seat('edit', 'ann');
    await save(true);
    await vi.advanceTimersByTimeAsync(LOCK_SETTLES_MS);
    await save(true);
    ann.type(typing('W')[0]!);
    await settle();
    expect(ann.refusals()).toEqual(['tab_locked']);
  });
});
