// @vitest-environment jsdom
import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const listImages = vi.hoisted(() => vi.fn());
vi.mock('@/lib/api-client', () => ({ apiListImages: listImages }));
const confinement = vi.hoisted(() => ({ current: null as object | null }));
vi.mock('@/lib/api/workbench-confinement', () => ({
  getWorkbenchConfinement: () => confinement.current,
}));

import { useImageStorage } from './useImageStorage';

describe('useImageStorage', () => {
  beforeEach(() => {
    listImages.mockReset();
    confinement.current = null;
  });

  it('reads ready where the gallery answers', async () => {
    listImages.mockResolvedValue([]);
    const { result } = renderHook(() => useImageStorage('o1', true));
    await waitFor(() => expect(listImages).toHaveBeenCalledWith('o1'));
    expect(result.current).toBe('ready');
  });

  it('reads unavailable where the gallery answers 503', async () => {
    listImages.mockResolvedValue(null);
    const { result } = renderHook(() => useImageStorage('o1', true));
    await waitFor(() => expect(result.current).toBe('unavailable'));
  });

  it('stays ready when the probe fails', async () => {
    listImages.mockImplementation(() => Promise.reject(new Error('offline')));
    const { result } = renderHook(() => useImageStorage('o1', true));
    await waitFor(() => expect(listImages).toHaveBeenCalled());
    expect(result.current).toBe('ready');
  });

  it('never probes when told not to', () => {
    const { result } = renderHook(() => useImageStorage('o1', false));
    expect(listImages).not.toHaveBeenCalled();
    expect(result.current).toBe('ready');
  });

  // A workbench's frame may not list the gallery (workbench-embeds.md): its picker uploads, and a refusal says why.
  it('never probes in a workbench', () => {
    confinement.current = { documentId: 'd1' };
    const { result } = renderHook(() => useImageStorage('o1', true));
    expect(listImages).not.toHaveBeenCalled();
    expect(result.current).toBe('ready');
  });

  it('ignores an answer that lands after it is gone', async () => {
    let answer: (list: null) => void = () => {};
    listImages.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { result, unmount } = renderHook(() => useImageStorage('o1', true));
    unmount();
    answer(null);
    await Promise.resolve();
    expect(result.current).toBe('ready');
  });
});
