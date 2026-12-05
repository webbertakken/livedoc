import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, createApiClient } from './client';

// docs/specs/015-api/cli.md E25: a create the api refused with 503 room_unavailable has kept nothing (D16), so it is
// sent once more, the same id and body, after its Retry-After (at most 10 s, 5 s when absent), and logged.

const base = 'https://docs-nu-api/api';
const ROOM_UNAVAILABLE = JSON.stringify({ error: 'room_unavailable' });
const CREATE = { method: 'POST', body: JSON.stringify({ id: 'doc-1', name: 'From the CLI' }) };

afterEach(() => vi.restoreAllMocks());

// A fetch answering each request with the next answer, and remembering what it was sent.
function answers(...list: (() => Response)[]) {
  const sent: { url: string; method: string; body: string }[] = [];
  const fetch = async (request: Request) => {
    sent.push({ url: request.url, method: request.method, body: await request.text() });
    return list[Math.min(sent.length, list.length) - 1]!();
  };
  return { sent, fetch };
}

const unavailable =
  (retryAfter?: string, error = ROOM_UNAVAILABLE) =>
  () =>
    new Response(error, {
      status: 503,
      ...(retryAfter ? { headers: { 'Retry-After': retryAfter } } : {}),
    });
const made = () => Response.json({ document: { id: 'doc-1' } }, { status: 201 });

function client(fetch: (request: Request) => Promise<Response>) {
  const waits: number[] = [];
  const failures: string[] = [];
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  const api = createApiClient({
    baseUrl: base,
    fetch,
    headers: () => ({}),
    onFailure: (kind) => failures.push(kind),
    wait: async (ms) => void waits.push(ms),
  });
  return { api, waits, failures, warn };
}

describe('a create the platform failed', () => {
  it('is sent once more, the same id and body, after its Retry-After, and logged', async () => {
    const { sent, fetch } = answers(unavailable('5'), made);
    const { api, waits, warn } = client(fetch);
    expect(await api.json('/documents', CREATE)).toEqual({ document: { id: 'doc-1' } });
    expect(sent).toHaveLength(2);
    expect(sent[1]).toEqual(sent[0]);
    expect(waits).toEqual([5_000]);
    expect(warn).toHaveBeenCalledWith(
      '[api-client] create retried after room_unavailable id=doc-1 wait_ms=5000',
    );
  });

  it('waits at most 10 s, and 5 s when no Retry-After is given', async () => {
    const long = client(answers(unavailable('120'), made).fetch);
    await long.api.json('/documents', CREATE);
    const none = client(answers(unavailable(), made).fetch);
    await none.api.json('/documents', CREATE);
    const bad = client(answers(unavailable('soon'), made).fetch);
    await bad.api.json('/documents', CREATE);
    expect([...long.waits, ...none.waits, ...bad.waits]).toEqual([10_000, 5_000, 5_000]);
  });

  it('fails as any server failure when the second send fails too', async () => {
    const { sent, fetch } = answers(unavailable('1'), unavailable('1'));
    const { api, failures } = client(fetch);
    await expect(api.json('/documents', CREATE)).rejects.toMatchObject({
      status: 503,
      code: 'room_unavailable',
    });
    expect(sent).toHaveLength(2);
    expect(failures).toEqual(['Http503', 'Http503']);
  });

  it.each([
    ['another 503', '/documents', CREATE, JSON.stringify({ error: 'storage_unavailable' })],
    [
      'a create without an id',
      '/documents',
      { method: 'POST', body: '{"name":"x"}' },
      ROOM_UNAVAILABLE,
    ],
    [
      'a body that is not JSON',
      '/documents',
      { method: 'POST', body: 'not json' },
      ROOM_UNAVAILABLE,
    ],
    ['another call', '/documents/doc-1/tabs', CREATE, ROOM_UNAVAILABLE],
    ['a read', '/documents', { method: 'GET' }, ROOM_UNAVAILABLE],
    ['a call naming no method', '/documents', {}, ROOM_UNAVAILABLE],
    [
      'a body that is not text',
      '/documents',
      { method: 'POST', body: new Blob(['{"id":"doc-1"}']) },
      ROOM_UNAVAILABLE,
    ],
  ])('never sends %s again', async (_, path, init, error) => {
    const { sent, fetch } = answers(unavailable('1', error), made);
    const { api, waits } = client(fetch);
    await expect(api.json(path, init)).rejects.toBeInstanceOf(ApiError);
    expect(sent).toHaveLength(1);
    expect(waits).toEqual([]);
  });

  it('never sends a 500 again', async () => {
    const { sent, fetch } = answers(() => new Response(ROOM_UNAVAILABLE, { status: 500 }), made);
    const { api } = client(fetch);
    await expect(api.json('/documents', CREATE)).rejects.toMatchObject({ status: 500 });
    expect(sent).toHaveLength(1);
  });

  it('retries through text answers and the raw fetch alike', async () => {
    const viaText = answers(unavailable('1'), made);
    expect((await client(viaText.fetch).api.text('/documents', CREATE)).body).toContain('doc-1');
    const viaFetch = answers(unavailable('1'), made);
    expect((await client(viaFetch.fetch).api.fetch('/documents', CREATE)).status).toBe(201);
    expect([viaText.sent.length, viaFetch.sent.length]).toEqual([2, 2]);
  });

  it('never sends a create again when the refusal cannot be read', async () => {
    const broken = () =>
      new Response(
        new ReadableStream({
          start: (controller) => controller.error(new Error('cut off')),
        }),
        { status: 503 },
      );
    const { sent, fetch } = answers(broken, made);
    await expect(client(fetch).api.fetch('/documents', CREATE)).resolves.toMatchObject({
      status: 503,
    });
    expect(sent).toHaveLength(1);
  });

  it('waits on a timer when no wait is given', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { sent, fetch } = answers(unavailable('2'), made);
    const api = createApiClient({ baseUrl: base, fetch, headers: () => ({}) });
    const pending = api.json('/documents', CREATE);
    await vi.advanceTimersByTimeAsync(1_999);
    expect(sent).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    await expect(pending).resolves.toEqual({ document: { id: 'doc-1' } });
    vi.useRealTimers();
  });
});
