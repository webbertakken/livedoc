// @vitest-environment jsdom
import { renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { CapabilitiesResponse } from '@livedoc/api-schema';
import { useFilesEnabled } from './useFilesEnabled';

let answer: Promise<CapabilitiesResponse>;
vi.mock('@/lib/api/capabilities', () => ({ apiGetCapabilities: () => answer }));

// docs/specs/006-document/blob-store.md "Without object storage".
describe('useFilesEnabled', () => {
  it('is null until the host answers, then its answer', async () => {
    let answerWith!: (caps: CapabilitiesResponse) => void;
    answer = new Promise((resolve) => (answerWith = resolve));
    const { result } = renderHook(() => useFilesEnabled());
    expect(result.current).toBeNull();
    answerWith({ aiEnabled: false, emailEnabled: false, filesEnabled: false });
    await waitFor(() => expect(result.current).toBe(false));
  });

  it('stays null where the answer does not say', async () => {
    answer = Promise.resolve({ aiEnabled: false, emailEnabled: false });
    const { result } = renderHook(() => useFilesEnabled());
    await answer;
    expect(result.current).toBeNull();
  });

  it('keeps no answer that lands after it is gone', async () => {
    let answerWith!: (caps: CapabilitiesResponse) => void;
    answer = new Promise((resolve) => (answerWith = resolve));
    const { result, unmount } = renderHook(() => useFilesEnabled());
    unmount();
    answerWith({ aiEnabled: false, emailEnabled: false, filesEnabled: true });
    await answer;
    expect(result.current).toBeNull();
  });
});
