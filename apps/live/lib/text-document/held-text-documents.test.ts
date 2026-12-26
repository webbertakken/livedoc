import { afterEach, describe, expect, it, vi } from 'vitest';
import { debugLog } from '@/lib/debug-log';
import {
  endTextDocumentVisit,
  holdTextDocument,
  keepTextDocumentTabs,
  releaseAllHeldForTests,
  type HeldBinding,
} from './held-text-documents';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

// docs/specs/034-text-documents/live-editing-and-storage.md "Kept across tab switches": a text document tab's live state
// and undo are held for the visit to its document, after its surface unmounts.

type Link = { name: string };
type FakeBinding = HeldBinding & { closed: number };

const fakeBinding = (): FakeBinding => {
  const binding: FakeBinding = {
    closed: 0,
    close: () => void (binding.closed += 1),
    doc: { destroy: vi.fn() },
  };
  return binding;
};

const where = (tabId: string, fingerprint = 'owner|share|room') => ({
  documentId: 'doc-1',
  tabId,
  fingerprint,
});

function hold(tabId: string, link: Link, fingerprint?: string) {
  const binding = fakeBinding();
  const open = vi.fn(async (_link: { readonly current: Link }) => binding);
  const held = holdTextDocument({ ...where(tabId, fingerprint), link, open });
  return { held, open, binding };
}

afterEach(() => {
  releaseAllHeldForTests();
  vi.mocked(debugLog).mockClear();
});

describe('holdTextDocument', () => {
  it('opens a tab’s state once, and gives the same state to the surface mounting again', async () => {
    const first = hold('t1', { name: 'first' });
    const opened = await first.held.binding;
    first.held.release();
    const again = hold('t1', { name: 'again' });
    expect(again.open).not.toHaveBeenCalled();
    expect(await again.held.binding).toBe(opened);
    expect(first.binding.closed).toBe(0);
    expect(debugLog).toHaveBeenCalledWith('[text-document] held', {
      tabId: 't1',
      how: 'reused',
      held: 1,
    });
  });

  it('routes the state’s link to the surface holding it now', async () => {
    let link: { readonly current: Link } | null = null;
    const binding = fakeBinding();
    const held = holdTextDocument({
      ...where('t1'),
      link: { name: 'first' },
      open: async (l) => {
        link = l;
        return binding;
      },
    });
    await held.binding;
    held.release();
    expect(link!.current.name).toBe('first');
    holdTextDocument({ ...where('t1'), link: { name: 'second' }, open: async () => binding });
    expect(link!.current.name).toBe('second');
  });

  it('opens again, closing the held state, for another reader, share code or place', async () => {
    const first = hold('t1', { name: 'a' });
    await first.held.binding;
    first.held.release();
    const other = hold('t1', { name: 'b' }, 'owner|share|local');
    expect(other.open).toHaveBeenCalledTimes(1);
    expect(first.binding.closed).toBe(1);
    expect(first.binding.doc.destroy).toHaveBeenCalled();
    expect(debugLog).toHaveBeenCalledWith('[text-document] released', {
      tabId: 't1',
      why: 'reopened',
    });
  });

  it('opens again after the held state is dropped', async () => {
    const first = hold('t1', { name: 'a' });
    await first.held.binding;
    first.held.drop('reopened');
    expect(first.binding.closed).toBe(1);
    const again = hold('t1', { name: 'b' });
    expect(again.open).toHaveBeenCalledTimes(1);
  });

  it('forgets an opening that fails, so the next one tries again', async () => {
    const failing = holdTextDocument({
      ...where('t1'),
      link: { name: 'a' },
      open: async () => {
        throw new Error('offline');
      },
    });
    await expect(failing.binding).rejects.toThrow('offline');
    failing.release();
    const again = hold('t1', { name: 'b' });
    expect(again.open).toHaveBeenCalledTimes(1);
  });

  it('holds at most four hidden tabs, letting go of the one hidden longest', async () => {
    const holds = ['t1', 't2', 't3', 't4', 't5'].map((tab) => hold(tab, { name: tab }));
    for (const { held } of holds) await held.binding;
    for (const { held } of holds) held.release();
    expect(holds[0]!.binding.closed).toBe(1);
    expect(holds.slice(1).map((h) => h.binding.closed)).toEqual([0, 0, 0, 0]);
    expect(debugLog).toHaveBeenCalledWith('[text-document] released', {
      tabId: 't1',
      why: 'over-cap',
    });
  });

  it('never lets go of a tab a surface still shows', async () => {
    const shown = hold('t0', { name: 'shown' });
    await shown.held.binding;
    const holds = ['t1', 't2', 't3', 't4', 't5'].map((tab) => hold(tab, { name: tab }));
    for (const { held } of holds) await held.binding;
    for (const { held } of holds) held.release();
    expect(shown.binding.closed).toBe(0);
  });
});

describe('the held undo manager', () => {
  const manager = () => ({ destroy: vi.fn() });

  it('is the same for the same body, and made afresh, the last destroyed, for another', async () => {
    const { held } = hold('t1', { name: 'a' });
    const body = {};
    const make = vi.fn(manager);
    const first = held.undoFor(body, make)!;
    expect(held.undoFor(body, make)).toBe(first);
    const other = held.undoFor({}, make);
    expect(other).not.toBe(first);
    expect(first.destroy).toHaveBeenCalled();
    expect(make).toHaveBeenCalledTimes(2);
  });

  it('is destroyed with the held state', async () => {
    const { held } = hold('t1', { name: 'a' });
    await held.binding;
    const undo = held.undoFor({}, manager)!;
    held.drop('reopened');
    expect(undo.destroy).toHaveBeenCalled();
    expect(held.undoFor({}, manager)).toBeNull();
  });

  it('keeps the document tab last shown', async () => {
    const first = hold('t1', { name: 'a' });
    first.held.showTab('t.b');
    first.held.release();
    expect(hold('t1', { name: 'b' }).held.shownTab).toBe('t.b');
  });
});

describe('the visit', () => {
  it('lets go of every tab of the document when it ends', async () => {
    const one = hold('t1', { name: 'a' });
    const two = hold('t2', { name: 'b' });
    await Promise.all([one.held.binding, two.held.binding]);
    one.held.release();
    endTextDocumentVisit('doc-1');
    expect(one.binding.closed).toBe(1);
    expect(two.binding.closed).toBe(1);
    expect(debugLog).toHaveBeenCalledWith('[text-document] released', {
      tabId: 't2',
      why: 'visit-ended',
    });
    expect(hold('t1', { name: 'c' }).open).toHaveBeenCalledTimes(1);
  });

  it('lets go of a deleted tab, keeping the others', async () => {
    const one = hold('t1', { name: 'a' });
    const two = hold('t2', { name: 'b' });
    await Promise.all([one.held.binding, two.held.binding]);
    keepTextDocumentTabs('doc-1', new Set(['t2']));
    expect(one.binding.closed).toBe(1);
    expect(two.binding.closed).toBe(0);
    expect(debugLog).toHaveBeenCalledWith('[text-document] released', {
      tabId: 't1',
      why: 'tab-deleted',
    });
  });

  it('closes a state still opening once it lands, when let go before', async () => {
    const binding = fakeBinding();
    let land: (b: FakeBinding) => void = () => {};
    const held = holdTextDocument({
      ...where('t1'),
      link: { name: 'a' },
      open: () => new Promise<FakeBinding>((resolve) => (land = resolve)),
    });
    endTextDocumentVisit('doc-1');
    land(binding);
    await held.binding.catch(() => {});
    await Promise.resolve();
    expect(binding.closed).toBe(1);
  });
});

// "Refused edits": a state whose change the room refused is opened again within the same hold.
describe('a held state the room refuses a change of', () => {
  type Refusable = FakeBinding & { refuse: () => void };
  const refusable = (): Refusable => {
    const listeners = new Set<() => void>();
    return Object.assign(fakeBinding(), {
      onRefused: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      refuse: () => {
        for (const listener of listeners) listener();
      },
    });
  };
  const holdRefusable = () => {
    const made: Refusable[] = [];
    const renewed = vi.fn();
    const open = vi.fn(async (_link: { readonly current: Link }, _refused: Refusable | null) => {
      made.push(refusable());
      return made.at(-1)!;
    });
    const again = () =>
      holdTextDocument<Refusable, Link>({ ...where('t1'), link: { name: 'one' }, open, renewed });
    return { held: again(), again, made, open, renewed };
  };
  const landed = () => new Promise((resolve) => setTimeout(resolve, 0));

  it('is opened again from the refused one, and the surface shown it at once, its undo gone', async () => {
    const { held, again, made, open, renewed } = holdRefusable();
    const first = await held.binding;
    const undo = { destroy: vi.fn() };
    held.undoFor({}, () => undo);
    first.refuse();
    await landed();
    expect(open).toHaveBeenLastCalledWith({ current: { name: 'one' } }, first);
    expect(renewed).toHaveBeenCalledExactlyOnceWith({ name: 'one' });
    expect(undo.destroy).toHaveBeenCalled();
    expect(first.doc.destroy).toHaveBeenCalled();
    expect(await again().binding).toBe(made[1]);
    // The new one may be refused in its turn.
    made[1]!.refuse();
    await landed();
    expect(await again().binding).toBe(made[2]);
  });

  it('is opened again while hidden, and shown when its tab is', async () => {
    const { held, again, made, renewed } = holdRefusable();
    (await held.binding).refuse();
    held.release();
    await landed();
    expect(renewed).not.toHaveBeenCalled();
    expect(await again().binding).toBe(made[1]);
  });

  it('is read again after a while when the state could not be', async () => {
    vi.useFakeTimers();
    try {
      const { held, made, open, renewed } = holdRefusable();
      const first = await held.binding;
      open.mockRejectedValueOnce(new Error('offline'));
      first.refuse();
      await vi.advanceTimersByTimeAsync(0);
      expect(renewed).not.toHaveBeenCalled();
      expect(first.doc.destroy).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(30_000);
      expect(renewed).toHaveBeenCalledTimes(1);
      expect(made).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('waits longer each time once every new state is refused in its turn', async () => {
    vi.useFakeTimers();
    try {
      const { held, made } = holdRefusable();
      await held.binding;
      for (let at = 0; at < 3; at += 1) {
        made.at(-1)!.refuse();
        await vi.advanceTimersByTimeAsync(0);
      }
      expect(made).toHaveLength(4);
      made.at(-1)!.refuse();
      await vi.advanceTimersByTimeAsync(900);
      expect(made).toHaveLength(4);
      await vi.advanceTimersByTimeAsync(200);
      expect(made).toHaveLength(5);
      made.at(-1)!.refuse();
      await vi.advanceTimersByTimeAsync(1_900);
      expect(made).toHaveLength(5);
      await vi.advanceTimersByTimeAsync(200);
      expect(made).toHaveLength(6);
    } finally {
      vi.useRealTimers();
    }
  });

  it('is let go, the new one closed, when the visit ends meanwhile', async () => {
    const { held, made, renewed } = holdRefusable();
    (await held.binding).refuse();
    endTextDocumentVisit('doc-1');
    await landed();
    expect(made.map(({ closed }) => closed)).toEqual([1, 1]);
    expect(renewed).not.toHaveBeenCalled();
  });
});
