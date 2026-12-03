// docs/specs/034-text-documents/performance.md "Loaded on first use": code only an act runs loads once, fetched with
// the parts while idle or awaited by the act; one that cannot load fails the act, is logged, and the next act fetches
// it anew.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

let lazyModule: typeof import('./lazy-module').lazyModule;
let prefetchParts: typeof import('./lazy-part-registry').prefetchParts;
beforeEach(async () => {
  vi.resetModules();
  ({ lazyModule } = await import('./lazy-module'));
  ({ prefetchParts } = await import('./lazy-part-registry'));
});
afterEach(() => vi.restoreAllMocks());

describe('lazyModule', () => {
  it('loads once, however many acts ask', async () => {
    const load = vi.fn(async () => ({ run: () => 'ran' }));
    const part = lazyModule('print', load);
    const [a, b] = await Promise.all([part.get(), part.get()]);
    expect(a.run()).toBe('ran');
    expect(b).toBe(a);
    expect(load).toHaveBeenCalledTimes(1);
    expect(part.loaded()).toBe(true);
  });

  it('is fetched with the parts, so an act after finds it in', async () => {
    const load = vi.fn(async () => ({ run: () => 'ran' }));
    const part = lazyModule('print', load);
    expect(part.loaded()).toBe(false);
    await prefetchParts();
    expect(part.loaded()).toBe(true);
    await part.get();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('fails the act when it cannot load, logs it, and fetches it anew next time', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const load = vi
      .fn<() => Promise<{ run: () => string }>>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ run: () => 'ran' });
    const part = lazyModule('print', load);
    await expect(part.get()).rejects.toThrow('offline');
    expect(warn).toHaveBeenCalledWith('[lazy-module] failed print', expect.any(Error));
    expect(part.loaded()).toBe(false);
    expect((await part.get()).run()).toBe('ran');
    expect(load).toHaveBeenCalledTimes(2);
  });
});
