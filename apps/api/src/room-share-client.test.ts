import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PART_CONCURRENCY,
  PART_DOCUMENTS_MAX,
  PART_WAIT_MS,
  partSharedTabs,
} from './room-share-client';
import type { Env } from './types';

// A change of owner asks the rooms to part (docs/specs/006-document/tab-document-many-to-many.md "One owner"): best
// effort, since nothing passes a room's doors before it has.

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  vi.spyOn(console, 'info').mockImplementation(() => {});
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function rooms(partShares: (id: string) => Promise<void>) {
  const env = {
    DOCUMENT_ROOM: {
      idFromName: (name: string) => name,
      get: (id: string) => ({ partShares: () => partShares(id) }),
    },
  } as unknown as Env;
  return env;
}
const ids = (n: number) => Array.from({ length: n }, (_, i) => `d${i}`);

describe('partSharedTabs', () => {
  it('asks each room, a few at a time, and no more than a request may', async () => {
    const asked: string[] = [];
    let inFlight = 0;
    let most = 0;
    const env = rooms(async (id) => {
      asked.push(id);
      most = Math.max(most, ++inFlight);
      await Promise.resolve();
      inFlight -= 1;
    });
    await partSharedTabs(env, ids(PART_DOCUMENTS_MAX + 5));
    expect(asked).toHaveLength(PART_DOCUMENTS_MAX);
    expect(most).toBe(PART_CONCURRENCY);
  });

  it('goes on past a room it cannot reach, and says so', async () => {
    const asked: string[] = [];
    const env = rooms(async (id) => {
      asked.push(id);
      if (id === 'd0') throw new Error('unreachable');
    });
    await partSharedTabs(env, ids(2));
    expect(asked).toEqual(['d0', 'd1']);
    expect(warn).toHaveBeenCalledWith('[tab-shares] owner change did not reach the room', {
      documentId: 'd0',
      error: 'Error: unreachable',
    });
  });

  it('holds the change of owner up no longer than its wait', async () => {
    vi.useFakeTimers();
    let done = false;
    const all = partSharedTabs(
      rooms(() => new Promise(() => {})),
      ids(3),
    ).then(() => (done = true));
    await vi.advanceTimersByTimeAsync(PART_WAIT_MS - 1);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await all;
    expect(done).toBe(true);
  });
});
