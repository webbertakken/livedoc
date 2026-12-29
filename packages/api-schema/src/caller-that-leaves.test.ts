import { describe, expect, it, vi } from 'vitest';
import { CLOSING_PAGE_MAX_BYTES, finishThoughCallerLeaves } from './caller-that-leaves';

// docs/specs/015-api/api.md "A caller that leaves".

const write = (body: BodyInit | null, length?: number, method = 'POST') =>
  new Request('https://docs.test/api/events', {
    method,
    body,
    headers: length === undefined ? {} : { 'Content-Length': String(length) },
    ...(body instanceof ReadableStream ? { duplex: 'half' } : {}),
  });

const holding = () => ({ waitUntil: vi.fn<(work: Promise<unknown>) => void>() });
const done = async () => new Response('done');

describe('a write whose caller leaves', () => {
  it('is held until it is answered', async () => {
    const held = holding();
    let store = () => {};
    const stored = new Promise<Response>((answer) => {
      store = () => answer(new Response('stored'));
    });
    const answer = finishThoughCallerLeaves(write('{}', 2), held, () => stored);
    await vi.waitFor(() => expect(held.waitUntil).toHaveBeenCalledOnce());

    const settled = vi.fn();
    void held.waitUntil.mock.calls[0]![0].then(settled);
    await new Promise((turn) => setTimeout(turn));
    expect(settled).not.toHaveBeenCalled();

    store();
    expect(await (await answer).text()).toBe('stored');
    expect(settled).toHaveBeenCalledOnce();
  });

  it('has its whole body in hand before anything is asked or held', async () => {
    const held = holding();
    let arrive = () => {};
    const body = new ReadableStream<Uint8Array>({
      start(stream) {
        arrive = () => {
          stream.enqueue(new TextEncoder().encode('{"a":1}'));
          stream.close();
        };
      },
    });
    const ask = vi.fn(async (request: Request) => new Response(await request.text()));
    const answer = finishThoughCallerLeaves(write(body, 7), held, ask);
    await new Promise((turn) => setTimeout(turn));
    expect(ask).not.toHaveBeenCalled();
    expect(held.waitUntil).not.toHaveBeenCalled();

    arrive();
    expect(await (await answer).text()).toBe('{"a":1}');
    expect(ask.mock.calls[0]![0].headers.get('Content-Length')).toBe('7');
  });

  it('is held without a body too', async () => {
    const held = holding();
    await finishThoughCallerLeaves(write(null, undefined, 'DELETE'), held, done);
    expect(held.waitUntil).toHaveBeenCalledOnce();
  });

  it('is held up to what a closing page can send, and not past it', async () => {
    const [most, more] = [holding(), holding()];
    await finishThoughCallerLeaves(write('a', CLOSING_PAGE_MAX_BYTES), most, done);
    await finishThoughCallerLeaves(write('a', CLOSING_PAGE_MAX_BYTES + 1), more, done);
    expect(most.waitUntil).toHaveBeenCalledOnce();
    expect(more.waitUntil).not.toHaveBeenCalled();
  });

  it('goes on as it came when it is long, says no length, or is a read', async () => {
    const held = holding();
    const ask = vi.fn<(request: Request) => Promise<Response>>(done);
    const asIs = [
      write('a', CLOSING_PAGE_MAX_BYTES + 1),
      write('a'),
      new Request('https://docs.test/api/home'),
    ];
    for (const request of asIs) await finishThoughCallerLeaves(request, held, ask);
    expect(ask.mock.calls.map(([request]) => request)).toEqual(asIs);
    expect(held.waitUntil).not.toHaveBeenCalled();
  });

  it('is answered where nothing can hold it', async () => {
    const answer = await finishThoughCallerLeaves(write('{}', 2), undefined, done);
    expect(await answer.text()).toBe('done');
  });
});
