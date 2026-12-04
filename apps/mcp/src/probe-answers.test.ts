import { Hono } from 'hono';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Env } from './env';
import { probeAnswers } from './probe-answers';

// docs/specs/016-platform/worker-issues.md "Probe answers": the mcp counts every 2xx it gives a probe path.

function setup(binding: Env['PROBE_ANSWERS']) {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const app = new Hono<{ Bindings: Env }>();
  app.use('*', probeAnswers);
  app.get('/.git/config', (c) => c.text('[core]'));
  app.get('/health', (c) => c.json({ status: 'ok' }));
  const env = { PROBE_ANSWERS: binding } as Env;
  return (path: string, ctx?: ExecutionContext) => app.request(path, {}, env, ctx);
}

afterEach(() => vi.restoreAllMocks());

describe('probeAnswers', () => {
  it('counts a 2xx given to a probe path, the answer unchanged', async () => {
    const count = vi.fn(async () => {});
    const res = await setup({ count })('/.git/config');
    expect(await res.text()).toBe('[core]');
    expect(count).toHaveBeenCalledOnce();
    expect(console.warn).toHaveBeenCalledWith(
      '[probe-answers] probe.answered',
      expect.objectContaining({ worker: 'mcp', family: 'source-control' }),
    );
  });

  it('hands the count to waitUntil when the runtime gives one', async () => {
    const count = vi.fn(async () => {});
    const waitUntil = vi.fn();
    await setup({ count })('/.git/config', {
      waitUntil,
      passThroughOnException: () => {},
      props: {},
    } as unknown as ExecutionContext);
    expect(waitUntil).toHaveBeenCalledOnce();
    await waitUntil.mock.calls[0]?.[0];
    expect(count).toHaveBeenCalledOnce();
  });

  it('counts nothing for a probe answered 404, or a path the mcp serves', async () => {
    const count = vi.fn(async () => {});
    const request = setup({ count });
    expect((await request('/.env')).status).toBe(404);
    expect((await request('/health')).status).toBe(200);
    expect(count).not.toHaveBeenCalled();
  });

  it('logs at error when the binding is missing', async () => {
    const res = await setup(undefined)('/.git/config');
    expect(res.status).toBe(200);
    expect(console.error).toHaveBeenCalledWith(
      '[probe-answers] probe.unrecorded',
      expect.objectContaining({ worker: 'mcp', why: 'Error: PROBE_ANSWERS unbound' }),
    );
  });
});
