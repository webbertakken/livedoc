// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// docs/specs/006-document/offline-mode.md "Durability honesty". Each `page()` is a page load in one browser.
const DAY = 86_400_000;
const persist = vi.fn(async () => false);
const persisted = vi.fn(async () => false);

async function page() {
  vi.resetModules();
  return (await import('./ask-to-keep')).askToKeepStorage;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  localStorage.clear();
  persist.mockReset().mockResolvedValue(false);
  persisted.mockReset().mockResolvedValue(false);
  vi.stubGlobal('navigator', { userAgent: 'Firefox', storage: { persist, persisted } });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('askToKeepStorage', () => {
  it('asks once a page, whoever wants it', async () => {
    persist.mockResolvedValue(true);
    const ask = await page();
    expect(await Promise.all([ask(), ask()])).toEqual([true, true]);
    expect(persist).toHaveBeenCalledTimes(1);
  });

  it('leaves a person who waved the question away alone for 30 days', async () => {
    await (
      await page()
    )();
    vi.setSystemTime(Date.now() + 29 * DAY);
    expect(await (await page())()).toBe(false);
    expect(persist).toHaveBeenCalledTimes(1);
    vi.setSystemTime(Date.now() + DAY);
    await (
      await page()
    )();
    expect(persist).toHaveBeenCalledTimes(2);
  });

  it('asks nothing of a browser that keeps it already', async () => {
    persisted.mockResolvedValue(true);
    expect(await (await page())()).toBe(true);
    expect(persist).not.toHaveBeenCalled();
  });

  it('answers no where the browser cannot say, or refuses the question', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    persist.mockRejectedValue(new Error('not here'));
    expect(await (await page())()).toBe(false);
    expect(console.warn).toHaveBeenCalled();
    vi.stubGlobal('navigator', {});
    expect(await (await page())()).toBe(false);
  });
});
