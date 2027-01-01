import { describe, expect, it, vi } from 'vitest';
import { runInlineScript } from '@livedoc/vitest-config/inline-script';

import { VIEW_TRANSITION_GUARD_SCRIPT } from './view-transition-guard';

const ORIGIN = 'https://docs.nu';

// docs/specs/019-marketing/marketing-site.md "Feature category pages": the view transition and what may go wrong.

// Runs the inline script against a stub window, and gives what it listens for.
function page() {
  const heard: Record<string, (event: unknown) => void> = {};
  const debug = vi.fn();
  runInlineScript(VIEW_TRANSITION_GUARD_SCRIPT, {
    addEventListener: (type: string, listener: (event: unknown) => void) => {
      heard[type] = listener;
    },
    location: { origin: ORIGIN },
    URL,
    console: { debug },
  });
  return { heard, debug };
}

// A transition of the browser: skipping it, by whoever, rejects `ready`.
function viewTransition() {
  let rejected: ((reason: unknown) => void) | undefined;
  return {
    skipTransition: vi.fn(),
    ready: {
      catch: (onRejected: (reason: unknown) => void) => {
        rejected = onRejected;
      },
    },
    isRejectionTaken: () => rejected !== undefined,
    reject: (reason: unknown) => rejected?.(reason),
  };
}

// Swaps the page to `url`.
function swapTo(url: string, withTransition = true) {
  const { heard, debug } = page();
  const transition = viewTransition();
  heard['pageswap']!({
    viewTransition: withTransition ? transition : null,
    activation: { entry: { url } },
  });
  return { transition, skipTransition: transition.skipTransition, debug };
}

// A rejection that nothing else holds; says whether the script claimed it.
function isClaimed(reason: unknown) {
  const preventDefault = vi.fn();
  page().heard['unhandledrejection']!({ reason, preventDefault });
  return preventDefault.mock.calls.length > 0;
}

describe('the view transition guard', () => {
  it('keeps the crossfade between two marketing pages', () => {
    expect(swapTo(`${ORIGIN}/features/diagrams`).skipTransition).not.toHaveBeenCalled();
    expect(swapTo(`${ORIGIN}/`).skipTransition).not.toHaveBeenCalled();
  });

  it('skips it into the editor, the help centre and the dashboard, and says so', () => {
    for (const path of [
      '/new?via=Home.Hero',
      '/document/abc',
      '/explorer',
      '/help/tabs',
      '/telemetry',
    ]) {
      const { skipTransition, debug } = swapTo(`${ORIGIN}${path}`);
      expect(skipTransition).toHaveBeenCalledTimes(1);
      expect(debug).toHaveBeenCalledWith(
        expect.stringContaining('[motion] view transition skipped'),
      );
    }
  });

  it('does nothing when the browser started no transition', () => {
    expect(() => swapTo(`${ORIGIN}/new`, false)).not.toThrow();
    expect(() => page().heard['pagereveal']!({ viewTransition: null })).not.toThrow();
  });

  it('takes the rejection of a transition that it skips', () => {
    expect(swapTo(`${ORIGIN}/new`).transition.isRejectionTaken()).toBe(true);
  });

  it('takes that of one between two marketing pages, which the browser may skip, and says why', () => {
    const { transition, debug } = swapTo(`${ORIGIN}/about`);
    transition.reject('Viewport size changed');
    expect(debug).toHaveBeenCalledWith(
      '[motion] view transition did not run',
      'Viewport size changed',
    );
  });

  it('takes it on the page that is arrived at too', () => {
    const transition = viewTransition();
    page().heard['pagereveal']!({ viewTransition: transition });
    expect(transition.isRejectionTaken()).toBe(true);
  });

  it('claims the rejection of a transition that the page was never handed', () => {
    const late = 'Transition was aborted because of invalid state. Page already revealed';
    expect(isClaimed({ name: 'InvalidStateError', message: late })).toBe(true);
  });

  it('leaves every other rejection to be reported', () => {
    for (const reason of [
      { name: 'AbortError', message: 'The user aborted a request.' },
      { name: 'InvalidStateError', message: 'The object is in an invalid state.' },
      new TypeError('Failed to fetch'),
      'Transition was aborted because of invalid state',
      undefined,
      null,
    ]) {
      expect(isClaimed(reason)).toBe(false);
    }
  });
});
