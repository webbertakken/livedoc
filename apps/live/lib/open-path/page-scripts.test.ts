// @vitest-environment jsdom
// docs/specs/016-platform/web-performance.md "After the page's own scripts": the code a tab draws with is asked for
// only once each script the page's HTML lists has arrived or failed, at most PAGE_SCRIPTS_MAX_WAIT_MS.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { afterPageScripts, PAGE_SCRIPTS_MAX_WAIT_MS } from './page-scripts';

const CHUNK = '/live/_next/static/chunks/';

function pageScript(name: string, async = true): HTMLScriptElement {
  const s = document.createElement('script');
  s.setAttribute('src', `${CHUNK}${name}`);
  if (async) s.setAttribute('async', '');
  document.head.appendChild(s);
  return s;
}

let fetched: Set<string>;
beforeEach(() => {
  fetched = new Set();
  vi.spyOn(performance, 'getEntriesByName').mockImplementation((name: string) =>
    fetched.has(name) ? [{ name } as PerformanceEntry] : [],
  );
});
afterEach(() => {
  document.head.innerHTML = '';
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const settled = () => new Promise((r) => setTimeout(r, 0));

describe('afterPageScripts', () => {
  it('asks at once when every page script has arrived', async () => {
    const s = pageScript('a.js');
    fetched.add(s.src);
    const load = vi.fn(async () => 'in');
    await expect(afterPageScripts(load)).resolves.toBe('in');
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('waits for a page script still arriving, then asks', async () => {
    const s = pageScript('a.js');
    const load = vi.fn(async () => 'in');
    const asked = afterPageScripts(load);
    await settled();
    expect(load).not.toHaveBeenCalled();
    s.dispatchEvent(new Event('load'));
    await expect(asked).resolves.toBe('in');
  });

  it('asks once a page script that failed has said so', async () => {
    const s = pageScript('a.js');
    const load = vi.fn(async () => 'in');
    const asked = afterPageScripts(load);
    s.dispatchEvent(new Event('error'));
    await expect(asked).resolves.toBe('in');
  });

  it('never waits for a chunk a loader injected (no async attribute)', async () => {
    pageScript('injected.js', false);
    const load = vi.fn(async () => 'in');
    await expect(afterPageScripts(load)).resolves.toBe('in');
  });

  it('asks at once outside a browser', async () => {
    vi.stubGlobal('document', undefined);
    const load = vi.fn(async () => 'in');
    await expect(afterPageScripts(load)).resolves.toBe('in');
    vi.unstubAllGlobals();
  });

  it('asks anyway after the longest wait', async () => {
    vi.useFakeTimers();
    pageScript('a.js');
    const load = vi.fn(async () => 'in');
    const asked = afterPageScripts(load);
    await vi.advanceTimersByTimeAsync(PAGE_SCRIPTS_MAX_WAIT_MS);
    await expect(asked).resolves.toBe('in');
  });
});
