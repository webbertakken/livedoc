import { beforeEach, describe, expect, it, vi } from 'vitest';

// The api holds a write whose caller may leave (docs/specs/015-api/api.md "A caller that leaves"): the runtime stops
// whatever a closed connection asked for, except what `waitUntil` was handed.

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
  return { answer, waitUntil };
};

const post = (body: unknown): RequestInit => {
  const text = JSON.stringify(body);
  return { method: 'POST', body: text, headers: { 'Content-Length': String(text.length) } };
};

beforeEach(() => {
  insertTelemetryEvents.mockReset();
});

describe('a write whose caller leaves', () => {
  it('is held until it is stored', async () => {
    let store = () => {};
    insertTelemetryEvents.mockReturnValue(new Promise<void>((stored) => (store = stored)));
    const { waitUntil } = ask(
      '/api/events',
      post({ events: [{ category: 'Page', action: 'View', type: '/about' }] }),
    );
    await vi.waitFor(() => expect(insertTelemetryEvents).toHaveBeenCalledOnce());
    expect(waitUntil).toHaveBeenCalledOnce();

    const settled = vi.fn();
    void waitUntil.mock.calls[0]![0].then(settled);
    await new Promise((turn) => setTimeout(turn));
    expect(settled).not.toHaveBeenCalled();

    store();
    await vi.waitFor(() => expect(settled).toHaveBeenCalledOnce());
  });

  it('is held for the small address of Reflex too', async () => {
    const { answer, waitUntil } = ask(REFLEX_PATH, post({}));
    await answer;
    expect(waitUntil).toHaveBeenCalledOnce();
  });
});
