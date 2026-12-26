// @vitest-environment jsdom
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TrashGroup } from '@/lib/trash-groups';

const { api } = vi.hoisted(() => ({
  api: { list: vi.fn(), purge: vi.fn(), empty: vi.fn() },
}));
vi.mock('@/lib/api-client', async () => ({
  ApiError: (await import('@/lib/api/core')).ApiError,
  apiListTrash: api.list,
  apiPurgeDocument: api.purge,
  apiEmptyTrash: api.empty,
  apiRestoreDocument: vi.fn(),
}));
vi.mock('@/hooks/persistence/useAfterDriveChange', () => ({ useAfterDriveChange: () => {} }));

import { ApiError } from '@/lib/api/core';
import { useTrash } from './useTrash';

const group = {
  scope: { kind: 'personal' },
  rows: [{ id: 'doc-1', name: 'Auth flow' }],
  telemetryType: 'Personal',
} as unknown as TrashGroup;
const toast = { error: vi.fn(), success: vi.fn(), warning: vi.fn() };
const onChanged = () => {};

async function openTrash() {
  const { result } = renderHook(() => useTrash('acct_ann', toast as never, onChanged));
  await waitFor(() => expect(result.current.listing).not.toBeNull());
  return result.current;
}

beforeEach(() => {
  vi.clearAllMocks();
  api.list.mockResolvedValue({ cloud: [], local: [] });
});

// docs/specs/013-workspace/workbench-embeds.md "Never more than the token".
describe('useTrash, when a delete for good did not happen', () => {
  it('says where it can be done when this editor may never make one', async () => {
    const refusal = new ApiError('purge document', 403, 'connection_cannot_delete');
    api.purge.mockRejectedValue(refusal);
    api.empty.mockRejectedValue(refusal);
    const trash = await openTrash();

    await act(() => trash.purge('doc-1', group));
    await act(() => trash.empty(group));

    expect(toast.error.mock.calls).toEqual([
      ['Deleting for good stays in LiveDoc itself. Open your Trash there.'],
      ['Deleting for good stays in LiveDoc itself. Open your Trash there.'],
    ]);
  });

  it('asks to try again when it failed', async () => {
    api.purge.mockRejectedValue(new Error('offline'));
    api.empty.mockRejectedValue(new ApiError('empty trash', 500, null));
    const trash = await openTrash();

    await act(() => trash.purge('doc-1', group));
    await act(() => trash.empty(group));

    expect(toast.error).toHaveBeenNthCalledWith(
      1,
      expect.stringMatching(/Auth flow.*Try again\.$/),
    );
    expect(toast.error).toHaveBeenNthCalledWith(2, 'Could not empty the Trash. Try again.');
  });
});
