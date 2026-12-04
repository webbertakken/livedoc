import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../types';
import { noteProbeAnswer, ProbeAnswers } from './probe-answers';
import { ledgerBinding, testLedger } from './test-ledger';

// docs/specs/016-platform/worker-issues.md "Probe answers": the api counts every 2xx it gives a probe path.

const NOW = Date.parse('2026-12-04T14:38:01Z');

function setup(opts: { bound?: boolean; down?: boolean } = {}) {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
  const { ledger } = testLedger();
  const env = (
    opts.bound === false
      ? {}
      : { WORKER_ISSUES_LEDGER: ledgerBinding(ledger, { down: () => opts.down ?? false }) }
  ) as Env;
  const pending: Promise<unknown>[] = [];
  const note = async (path: string, status: number, waitUntil = true) => {
    noteProbeAnswer(
      env,
      new Request(`https://docs.nu${path}`),
      new Response(null, { status }),
      waitUntil ? (p) => void pending.push(p) : undefined,
    );
    await Promise.all(pending);
  };
  return { ledger, env, note, answers: () => ledger.probeAnswers(['2026-12-04']) };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('noteProbeAnswer', () => {
  it('counts a 2xx given to a probe path on its UTC day', async () => {
    const { note, answers } = setup();
    await note('/api/%252eenv', 200);
    await note('/api/actuator/env', 204);
    expect(answers()).toBe(2);
    expect(console.warn).toHaveBeenCalledWith(
      '[probe-answers] probe.answered',
      expect.objectContaining({ worker: 'api', family: 'secret-files', host: 'docs.nu' }),
    );
  });

  it('counts nothing for a probe answered 404, or a path LiveDoc serves', async () => {
    const { note, answers } = setup();
    await note('/api/.env', 404);
    await note('/api/home', 200);
    expect(answers()).toBe(0);
    expect(console.warn).not.toHaveBeenCalled();
  });

  it('logs at error when the ledger is unbound or down', async () => {
    await setup({ bound: false }).note('/.git/config', 200);
    await setup({ down: true }).note('/.git/config', 200);
    expect(console.error).toHaveBeenCalledWith(
      '[probe-answers] probe.unrecorded',
      expect.objectContaining({ why: 'Error: worker issues ledger unbound' }),
    );
    expect(console.error).toHaveBeenCalledWith(
      '[probe-answers] probe.unrecorded',
      expect.objectContaining({ why: 'Error: ledger down' }),
    );
  });

  it('answers without waiting when no waitUntil is given', async () => {
    const { note } = setup();
    await expect(note('/api/.env', 200, false)).resolves.toBeUndefined();
  });
});

describe('ProbeAnswers', () => {
  it("counts the mcp's probe answer in the ledger", async () => {
    const { env, answers } = setup();
    await new ProbeAnswers({} as ExecutionContext, env).count();
    expect(answers()).toBe(1);
  });
});
