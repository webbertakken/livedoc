// @vitest-environment jsdom
// docs/specs/035-pdf-documents/signing.md "The signatures panel": the signatures read and checked once a stored
// file; what changed after a signature read when asked, one at a time, once each; one that can't be read says so.
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LaterChanges } from '@livedoc/pdf-documents';
import { usePdfSignatures } from './usePdfSignatures';

const logged = vi.hoisted(() => ({ debugLog: vi.fn() }));
vi.mock('@/lib/debug-log', () => logged);

const CHANGES: LaterChanges = {
  marksAdded: [1],
  marksChanged: [],
  marksRemoved: [],
  fieldsFilled: 0,
  signatures: 0,
  pages: false,
  drawn: [],
  verification: false,
  other: false,
};

const engineWith = (laterChanges: (at: number) => Promise<LaterChanges | 'unreadable' | null>) => ({
  signatures: vi.fn(async () => []),
  checkSignature: vi.fn(),
  laterChanges: vi.fn(laterChanges),
});

beforeEach(() => logged.debugLog.mockClear());

describe('what changed after a signature', () => {
  it('is read when asked, once each, one at a time', async () => {
    const order: string[] = [];
    let release = () => {};
    const engine = engineWith(async (at) => {
      order.push(`start ${at}`);
      if (at === 0) await new Promise<void>((resolve) => (release = resolve));
      order.push(`end ${at}`);
      return at === 0 ? CHANGES : null;
    });
    const { result } = renderHook(() => usePdfSignatures(engine, 'key-1'));
    act(() => {
      result.current.readChanges(0);
      result.current.readChanges(1);
      result.current.readChanges(0);
    });
    await waitFor(() => expect(order).toEqual(['start 0']));
    expect(result.current.changes.size).toBe(0);
    release();
    await waitFor(() => expect(result.current.changes.size).toBe(2));
    expect(order).toEqual(['start 0', 'end 0', 'start 1', 'end 1']);
    expect(result.current.changes.get(0)).toEqual({ phase: 'read', changes: CHANGES });
    expect(result.current.changes.get(1)).toEqual({ phase: 'read', changes: null });
    expect(engine.laterChanges).toHaveBeenCalledTimes(2);
  });

  it('says one could not be read, and logs why', async () => {
    const engine = engineWith(async () => {
      throw new Error('not_opened');
    });
    const { result } = renderHook(() => usePdfSignatures(engine, 'key-1'));
    act(() => result.current.readChanges(0));
    await waitFor(() => expect(result.current.changes.get(0)).toEqual({ phase: 'failed' }));
    expect(logged.debugLog).toHaveBeenCalledWith(
      '[pdf] later-changes-failed reason=Error: not_opened',
    );
  });

  // A signed version that no longer opens (a rewrite since) is an answer, so the engine goes on.
  it('says one whose signed version does not open could not be read', async () => {
    const engine = engineWith(async () => 'unreadable');
    const { result } = renderHook(() => usePdfSignatures(engine, 'key-1'));
    act(() => result.current.readChanges(0));
    await waitFor(() => expect(result.current.changes.get(0)).toEqual({ phase: 'failed' }));
  });

  it('is read again for a new stored file, and never before one', async () => {
    const engine = engineWith(async () => CHANGES);
    const { result, rerender } = renderHook(({ key }) => usePdfSignatures(engine, key), {
      initialProps: { key: null as string | null },
    });
    act(() => result.current.readChanges(0));
    expect(engine.laterChanges).not.toHaveBeenCalled();
    rerender({ key: 'key-1' });
    act(() => result.current.readChanges(0));
    await waitFor(() => expect(result.current.changes.size).toBe(1));
    rerender({ key: 'key-2' });
    expect(result.current.changes.size).toBe(0);
    act(() => result.current.readChanges(0));
    await waitFor(() => expect(result.current.changes.size).toBe(1));
    expect(engine.laterChanges).toHaveBeenCalledTimes(2);
  });
});

// signing.md "The page button": a visible signature's button asks its row to take focus, each time anew.
describe('a row asked to take focus', () => {
  it('is the one asked, counted each time', () => {
    const engine = engineWith(async () => null);
    const { result } = renderHook(() => usePdfSignatures(engine, 'key-1'));
    expect(result.current.focused).toBeNull();
    act(() => result.current.focusRow(2));
    expect(result.current.focused).toEqual({ at: 2, n: 1 });
    act(() => result.current.focusRow(2));
    expect(result.current.focused).toEqual({ at: 2, n: 2 });
  });
});
