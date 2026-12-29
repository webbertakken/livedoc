import { beforeEach, describe, expect, it, vi } from 'vitest';

// A write is finished though its caller leaves (docs/specs/015-api/api.md "A caller that leaves"): the runtime stops
// whatever a closed connection asked for, except what `waitUntil` was handed before.

const { insertTelemetryEvents } = vi.hoisted(() => ({ insertTelemetryEvents: vi.fn() }));
vi.mock('./auth/session-token', () => ({ getAccountSession: async () => null }));
vi.mock('./db', () => ({ insertTelemetryEvents, resolveApiToken: async () => null }));

import worker from './index';
import { REFLEX_PATH } from './reflex-address';
import type { Env } from './types';

const env = { TELEMETRY_ENABLED: 'true' } as Env;

const ask = (path: string, init?: RequestInit) => {
  const waitUntil = vi.fn<(work: Promise<unknown>) => void>();
  const answer = worker.fetch(new Request(`https://docs.test${path}`, init), env, {
    waitUntil,
  } as unknown as ExecutionContext);
  // Read before anything is awaited: a caller may leave at any later moment.
  return { answer, heldAtOnce: waitUntil.mock.calls.map(([work]) => work) };
};

const post = (body: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(body) });

beforeEach(() => {
  insertTelemetryEvents.mockReset();
});

describe('a write whose caller leaves', () => {
  it('is held from the start until it is stored', async () => {
    let store = () => {};
    insertTelemetryEvents.mockReturnValue(new Promise<void>((stored) => (store = stored)));
    const { heldAtOnce } = ask(
      '/api/events',
      post({ events: [{ category: 'Page', action: 'View', type: '/about' }] }),
    );
    expect(heldAtOnce).toHaveLength(1);

    const settled = vi.fn();
    void heldAtOnce[0]!.then(settled);
    await vi.waitFor(() => expect(insertTelemetryEvents).toHaveBeenCalledOnce());
    expect(settled).not.toHaveBeenCalled();

    store();
    await vi.waitFor(() => expect(settled).toHaveBeenCalledOnce());
  });

  it('is held for the small address of Reflex too', async () => {
    const { answer, heldAtOnce } = ask(REFLEX_PATH, post({}));
    expect(heldAtOnce).toHaveLength(1);
    await answer;
  });

  it('holds nothing for a read', async () => {
    const { answer, heldAtOnce } = ask('/api/capabilities');
    expect(heldAtOnce).toEqual([]);
    await answer;
  });
});
