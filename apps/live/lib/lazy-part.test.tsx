// @vitest-environment jsdom
// docs/specs/034-text-documents/performance.md "Loaded on first use": a part loads on first use, never with the
// surface; prefetched when idle or at once; one opened before it arrived appears as it does, nothing in its place; one
// that cannot load is closed, said in a toast and logged, and the next try fetches it anew.
import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const warning = vi.fn();
vi.mock('@/hooks/ui/useToast', () => ({ useToast: () => ({ warning }) }));

// A fresh registry for each test: the setup's prefetch before each test never reaches the parts made here.
let lazyPart: typeof import('./lazy-part').lazyPart;
let prefetchParts: typeof import('./lazy-part-registry').prefetchParts;
let prefetchPartsWhenIdle: typeof import('./lazy-part-registry').prefetchPartsWhenIdle;
beforeEach(async () => {
  vi.resetModules();
  ({ lazyPart } = await import('./lazy-part'));
  ({ prefetchParts, prefetchPartsWhenIdle } = await import('./lazy-part-registry'));
});

afterEach(() => {
  warning.mockClear();
  vi.useRealTimers();
});

type Props = { label: string; onClose?: () => void };
const Shown = ({ label }: Props) => <p>{label}</p>;

/** A loader resolved or rejected by hand, counting its calls. */
function deferred() {
  const calls: {
    resolve: (c: (p: Props) => React.ReactNode) => void;
    reject: (e: Error) => void;
  }[] = [];
  const load = vi.fn(
    () =>
      new Promise<(p: Props) => React.ReactNode>((resolve, reject) =>
        calls.push({ resolve, reject }),
      ),
  );
  return { load, calls };
}

describe('lazyPart', () => {
  it('loads on first render, drawing nothing until it arrives, then the part', async () => {
    const { load, calls } = deferred();
    const Part = lazyPart('first', load);
    expect(load).not.toHaveBeenCalled();
    render(<Part label="Hello" />);
    expect(load).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Hello')).toBeNull();
    await act(async () => calls[0]!.resolve(Shown));
    expect(screen.getByText('Hello')).toBeTruthy();
  });

  it('fetches once however often it is asked, and draws at once when prefetched', async () => {
    const { load, calls } = deferred();
    const Part = lazyPart('once', load);
    const a = Part.prefetch();
    const b = Part.prefetch();
    calls[0]!.resolve(Shown);
    expect(await a).toBe(true);
    expect(await b).toBe(true);
    render(<Part label="Ready" />);
    expect(screen.getByText('Ready')).toBeTruthy();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('closes a part that cannot load, says so, logs it, and fetches anew on the next try', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { load, calls } = deferred();
    const Part = lazyPart('offline', load);
    const onClose = vi.fn();
    const { unmount } = render(<Part label="Nope" onClose={onClose} />);
    await act(async () => calls[0]!.reject(new Error('Failed to fetch')));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(warning).toHaveBeenCalledWith(
      'That could not open. Check your connection, then try again.',
    );
    expect(warn).toHaveBeenCalledWith('[lazy-part] failed offline', expect.any(Error));
    unmount();
    render(<Part label="Again" />);
    expect(load).toHaveBeenCalledTimes(2);
    await act(async () => calls[1]!.resolve(Shown));
    expect(screen.getByText('Again')).toBeTruthy();
    warn.mockRestore();
  });

  it('says nothing for a part unmounted before its load failed', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { load, calls } = deferred();
    const Part = lazyPart('gone', load);
    const onClose = vi.fn();
    const { unmount } = render(<Part label="x" onClose={onClose} />);
    unmount();
    await act(async () => calls[0]!.reject(new Error('Failed to fetch')));
    expect(onClose).not.toHaveBeenCalled();
    expect(warning).not.toHaveBeenCalled();
    const again = Part.prefetch();
    calls[1]!.resolve(Shown);
    expect(await again).toBe(true);
    warn.mockRestore();
  });
});

describe('prefetching', () => {
  it('fetches every part still missing at once', async () => {
    const one = deferred();
    const two = deferred();
    lazyPart('all-a', one.load);
    lazyPart('all-b', two.load);
    const done = prefetchParts();
    expect(one.load).toHaveBeenCalledTimes(1);
    expect(two.load).toHaveBeenCalledTimes(1);
    one.calls[0]!.resolve(Shown);
    two.calls[0]!.resolve(Shown);
    await done;
  });

  it('fetches parts one after another while idle, and stops when cancelled', async () => {
    vi.useFakeTimers();
    const one = deferred();
    const two = deferred();
    lazyPart('idle-a', one.load);
    lazyPart('idle-b', two.load);
    const idle = vi.fn((run: () => void) => setTimeout(run, 0) as unknown as number);
    const cancel = prefetchPartsWhenIdle(idle);
    await act(async () => vi.advanceTimersByTime(1));
    expect(one.load).toHaveBeenCalledTimes(1);
    expect(two.load).not.toHaveBeenCalled();
    await act(async () => one.calls[0]!.resolve(Shown));
    await act(async () => vi.advanceTimersByTime(1));
    expect(two.load).toHaveBeenCalledTimes(1);
    cancel();
    two.calls[0]!.resolve(Shown);
  });
});
