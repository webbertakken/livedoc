import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createTeller, type TellerSurroundings } from './teller';

// The part of Reflex that is on every page (docs/specs/017-telemetry/reflex.md "On the page").

const ORIGIN = 'https://docs.nu';

type Heard = Record<string, (event: never) => void>;

function page(over: Partial<TellerSurroundings> = {}) {
  const heard: Heard = {};
  vi.stubGlobal('window', {
    location: { origin: ORIGIN },
    addEventListener: (type: string, listener: (event: never) => void) => {
      heard[type] = listener;
    },
  });
  const telling = { error: vi.fn(), event: vi.fn(), turn: vi.fn(async () => true) };
  const beginTelling = vi.fn(() => telling);
  let isOptedIn = true;
  let changed = () => {};
  let idle = () => {};
  const teller = createTeller({
    version: 'abc',
    isOptedIn: () => isOptedIn,
    onPreferences: (then) => (changed = then),
    whenIdle: (then) => (idle = then),
    load: async () => ({ beginTelling }),
    isOfTheEdge: () => false,
    ...over,
  });
  const settle = () => new Promise((resolve) => setTimeout(resolve));
  return {
    teller,
    telling,
    beginTelling,
    throwIn: (error: unknown, filename = `${ORIGIN}/live/_next/a.js`, defaultPrevented = false) => {
      const event = {
        error,
        message: String(error),
        filename,
        defaultPrevented,
        stopImmediatePropagation: vi.fn(),
      };
      heard['error']?.(event as never);
      return event;
    },
    reject: (reason: unknown, defaultPrevented = false) =>
      heard['unhandledrejection']?.({ reason, defaultPrevented } as never),
    becomeIdle: async () => {
      idle();
      await settle();
    },
    set: async (on: boolean) => {
      isOptedIn = on;
      changed();
      await settle();
    },
  };
}

beforeEach(() => vi.unstubAllGlobals());

describe('a teller of Reflex', () => {
  it('fetches the rest only once the page is idle, and begins once', async () => {
    const { teller, beginTelling, becomeIdle } = page();

    teller.start();
    teller.start();
    expect(beginTelling).not.toHaveBeenCalled();
    await becomeIdle();
    await becomeIdle();

    expect(beginTelling).toHaveBeenCalledExactlyOnceWith('abc');
  });

  it('tells nothing in a build without a version', async () => {
    const { teller, beginTelling, throwIn, becomeIdle } = page({ version: null });

    teller.start();
    throwIn(new Error('early'));
    await becomeIdle();

    expect(beginTelling).not.toHaveBeenCalled();
  });

  it('keeps what broke before the rest was there, and then leaves the window to it', async () => {
    const { teller, telling, throwIn, reject, becomeIdle } = page();
    const [thrown, rejected, caught] = [new Error('a'), new Error('b'), new Error('c')];

    teller.start();
    throwIn(thrown);
    reject(rejected);
    teller.error(caught);
    await becomeIdle();
    throwIn(new Error('heard by the package itself'));

    expect(telling.error.mock.calls).toEqual([[thrown], [rejected], [caught]]);
  });

  it('keeps the events of before, up to what one message holds', async () => {
    const { teller, telling, becomeIdle } = page();

    teller.start();
    for (let nth = 0; nth < 150; nth++) teller.event('UI', 'Opened', `${nth}`);
    await becomeIdle();
    teller.event('Tab', 'Created');

    expect(telling.event).toHaveBeenCalledTimes(101);
    expect(telling.event).toHaveBeenLastCalledWith('Tab', 'Created');
  });

  it('keeps no more than twenty early errors', async () => {
    const { teller, telling, throwIn, becomeIdle } = page();

    teller.start();
    for (let nth = 0; nth < 50; nth++) throwIn(new Error(`${nth}`));
    await becomeIdle();

    expect(telling.error).toHaveBeenCalledTimes(20);
  });

  it('leaves out early errors that are not of this site', async () => {
    const { teller, telling, throwIn, reject, becomeIdle } = page();
    const ofAnExtension = new Error('x');
    ofAnExtension.stack = 'Error: x\n at f (chrome-extension://abc/a.js:1:1)';

    teller.start();
    throwIn(new Error('x'), 'https://elsewhere.example/a.js');
    throwIn('ResizeObserver loop completed with undelivered notifications.');
    throwIn(ofAnExtension);
    reject(ofAnExtension);
    await becomeIdle();

    expect(telling.error).not.toHaveBeenCalled();
  });

  it('leaves out early errors that the page has claimed, as the package does', async () => {
    const { teller, telling, throwIn, reject, becomeIdle } = page();

    teller.start();
    throwIn(new Error('x'), `${ORIGIN}/_next/a.js`, true);
    reject(new Error('y'), true);
    await becomeIdle();

    expect(telling.error).not.toHaveBeenCalled();
  });

  it("keeps the edge's own snippet from the package as well", async () => {
    const { teller, telling, throwIn, becomeIdle } = page({ isOfTheEdge: () => true });

    teller.start();
    const early = throwIn(new Error('x'));
    await becomeIdle();
    const late = throwIn(new Error('x'));

    expect(telling.error).not.toHaveBeenCalled();
    expect(early.stopImmediatePropagation).toHaveBeenCalledOnce();
    expect(late.stopImmediatePropagation).toHaveBeenCalledOnce();
  });

  it('says so and tells nothing when the rest does not load', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { teller, becomeIdle } = page({ load: () => Promise.reject(new Error('gone')) });

    teller.start();
    await becomeIdle();

    expect(() => teller.error(new Error('x'))).not.toThrow();
    expect(warn).toHaveBeenCalledOnce();
  });
});

describe('the Settings switch', () => {
  it('fetches and tells nothing while it is off', async () => {
    const { teller, beginTelling, throwIn, set, becomeIdle } = page({ isOptedIn: () => false });

    teller.start();
    throwIn(new Error('x'));
    await becomeIdle();
    await set(false);

    expect(beginTelling).not.toHaveBeenCalled();
  });

  it('turns Reflex off and on with it', async () => {
    const { teller, telling, set, becomeIdle } = page();
    teller.start();
    await becomeIdle();

    await set(false);
    teller.error(new Error('while off'));
    teller.event('Tab', 'Created');
    expect(telling.event).not.toHaveBeenCalled();
    expect(telling.turn.mock.calls).toEqual([['off']]);
    expect(telling.error).not.toHaveBeenCalled();

    await set(true);
    expect(telling.turn.mock.calls).toEqual([['off'], ['on']]);
  });

  it('asks nothing when another preference changed', async () => {
    const { teller, telling, set, becomeIdle } = page();
    teller.start();
    await becomeIdle();

    await set(true);

    expect(telling.turn).not.toHaveBeenCalled();
  });

  it('forgets what waited when it goes off before the rest is there', async () => {
    const { teller, beginTelling, telling, throwIn, set, becomeIdle } = page();
    teller.start();
    throwIn(new Error('before'));

    await set(false);
    await becomeIdle();
    expect(beginTelling).not.toHaveBeenCalled();

    await set(true);
    expect(beginTelling).toHaveBeenCalledOnce();
    expect(telling.error).not.toHaveBeenCalled();
  });
});
