// @vitest-environment jsdom
// docs/specs/035-pdf-documents/comments.md "In the file": the file's own threads, read once a stored file and again
// when it is replaced; none while nothing is open; a read that fails said in the log, never a thread made up.
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BlobKey } from '@livedoc/document';
import { PageName, type FileThread } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { usePdfFileThreads } from './usePdfFileThreads';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

const FIRST = 'a'.repeat(64) as BlobKey;
const SECOND = 'b'.repeat(64) as BlobKey;
const thread = (mark: string): FileThread => ({
  mark,
  page: PageName.ofObject(3),
  resolved: false,
  comments: [],
  states: [],
});

beforeEach(() => vi.mocked(debugLog).mockClear());

describe('usePdfFileThreads', () => {
  it('reads the threads of each stored file, and none of the one before', async () => {
    const fileThreads = vi
      .fn<() => Promise<readonly FileThread[]>>()
      .mockResolvedValueOnce([thread('one')])
      .mockResolvedValueOnce([thread('two')]);
    const engine = { fileThreads };
    const { result, rerender } = renderHook(({ file }) => usePdfFileThreads(engine, file), {
      initialProps: { file: FIRST },
    });
    await waitFor(() => expect(result.current.map((t) => t.mark)).toEqual(['one']));
    rerender({ file: SECOND });
    expect(result.current).toEqual([]);
    await waitFor(() => expect(result.current.map((t) => t.mark)).toEqual(['two']));
    expect(fileThreads).toHaveBeenCalledTimes(2);
  });

  it('reads none with nothing open', () => {
    const fileThreads = vi.fn<() => Promise<readonly FileThread[]>>();
    const { result } = renderHook(() => usePdfFileThreads({ fileThreads }, null));
    expect(result.current).toEqual([]);
    expect(fileThreads).not.toHaveBeenCalled();
  });

  it('says so when the engine cannot read them, and shows none', async () => {
    const fileThreads = vi
      .fn<() => Promise<readonly FileThread[]>>()
      .mockRejectedValue(new Error('stopped'));
    const { result } = renderHook(() => usePdfFileThreads({ fileThreads }, FIRST));
    await waitFor(() =>
      expect(debugLog).toHaveBeenCalledWith('[pdf] threads-read failed', 'Error: stopped'),
    );
    expect(result.current).toEqual([]);
  });
});
