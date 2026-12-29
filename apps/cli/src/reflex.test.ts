import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { configDir } from './config/paths';
import { EXIT } from './output/exit-codes';
import { tellOfRun } from './reflex';
import { fakeIo } from './testing/fake-io';

// docs/specs/017-telemetry/reflex.md "The CLI".

type Asked = { asks?: boolean; version: string | null };

const reflex = {
  error: vi.fn<(thrown: unknown) => void>(),
  turn: vi.fn<(to: 'on' | 'off') => boolean>(),
};
const tellReflex = vi.fn<(said: Asked) => Promise<typeof reflex>>();
const load = () =>
  Promise.resolve({ tellReflex, cliWords: () => ({}) }) as unknown as ReturnType<
    NonNullable<Parameters<typeof tellOfRun>[2]>
  >;

const told = (line: string, given: Parameters<typeof fakeIo>[0] = {}) =>
  // The count that every other test keeps off (fake-io.ts) is on here.
  tellOfRun(
    line.split(' '),
    fakeIo({ ...given, env: { LIVEDOC_TELEMETRY: '1', ...given?.env } }),
    load,
  );

const configured = (text: string) => ({
  files: { [`${configDir(fakeIo())}/config.toml`]: text },
});

beforeEach(() => {
  vi.stubEnv('LIVEDOC_CLI_RELEASED', 'true');
  vi.clearAllMocks();
  tellReflex.mockResolvedValue(reflex);
});

afterEach(() => vi.unstubAllEnvs());

describe('a run that tells Reflex', () => {
  it('may ask somebody, once, before the command', async () => {
    await told('document ls');

    expect(tellReflex).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        reflex: 'https://reflex.webber.workers.dev/webber/livedoc',
        asks: true,
      }),
    );
  });

  it.each(['document ls --json', 'document ls -q', 'sync --hook'])(
    'asks nothing while a script or a hook waits: %s',
    async (line) => {
      await told(line);

      expect(tellReflex).toHaveBeenCalledWith(expect.objectContaining({ asks: false }));
    },
  );

  it('uses the real package and the words of the real commands', async () => {
    vi.stubEnv('REFLEX_TELEMETRY', '0');

    const run = await tellOfRun(
      ['document', 'ls'],
      fakeIo({ env: { LIVEDOC_TELEMETRY: '1' } }),
    );

    expect(() => run.fault(new Error('x'))).not.toThrow();
  });

  it('hands over a fault of ours', async () => {
    const thrown = new TypeError('x is undefined');

    (await told('document ls')).fault(thrown);

    expect(reflex.error).toHaveBeenCalledWith(thrown);
  });
});

describe('a run that tells nothing', () => {
  it('is one of a build that we did not release', async () => {
    vi.stubEnv('LIVEDOC_CLI_RELEASED', 'false');

    const run = await told('document ls');
    run.fault(new Error('x'));
    run.ended(EXIT.done);

    expect(tellReflex).not.toHaveBeenCalled();
  });

  it.each([
    ['another host', 'document ls --host https://docs.example', {}],
    ['another host in its profile', 'document ls', { env: { LIVEDOC_HOST: 'https://a.example' } }],
    ['--no-telemetry', 'document ls --no-telemetry', {}],
    ['LIVEDOC_TELEMETRY=0', 'document ls', { env: { LIVEDOC_TELEMETRY: '0' } }],
    ['telemetry off', 'document ls', configured('telemetry = false')],
    ['a line that is no command', 'documnt ls', {}],
    ['no command', 'document', {}],
    ['help', 'document ls --help', {}],
    ['the version', 'sync --version', {}],
  ])('is one with %s', async (_why, line, given) => {
    await told(line, given);

    expect(tellReflex).not.toHaveBeenCalled();
  });
});

describe('livedoc telemetry', () => {
  it.each(['on', 'off'] as const)('turns Reflex %s as well, and asks nothing', async (to) => {
    const run = await told(`telemetry ${to}`, configured('telemetry = false'));
    expect(tellReflex).toHaveBeenCalledWith(expect.objectContaining({ asks: false }));

    run.ended(EXIT.failure);
    expect(reflex.turn).not.toHaveBeenCalled();
    run.ended(EXIT.done);
    expect(reflex.turn).toHaveBeenCalledExactlyOnceWith(to);
  });

  it('is left alone by any other command', async () => {
    (await told('document ls')).ended(EXIT.done);

    expect(reflex.turn).not.toHaveBeenCalled();
  });
});
