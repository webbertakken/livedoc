// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { storageFullWords } from '@livedoc/api-schema';

const toast = vi.hoisted(() => ({ warning: vi.fn() }));
vi.mock('@/hooks/ui/useToast', () => ({ useToast: () => toast }));

import { apiFetch } from '@/lib/api/core';
import { StorageFullNotice } from './StorageFullNotice';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  toast.warning.mockReset();
});

const answer = (status: number, body: unknown) =>
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify(body), { status }));
const write = async () => {
  const response = await apiFetch('/api/custom-themes', { method: 'POST', body: '{}' });
  await new Promise((resolve) => setTimeout(resolve));
  return response;
};

describe('StorageFullNotice', () => {
  it('says what is full and what can be done, and leaves the answer to its caller', async () => {
    render(<StorageFullNotice />);
    const message = storageFullWords('yours', true);
    answer(403, { error: 'storage_full', reason: 'yours', message });
    const response = await write();
    expect(toast.warning).toHaveBeenCalledExactlyOnceWith(message);
    expect(await response.json()).toMatchObject({ error: 'storage_full' });
  });

  it('says nothing of any other refusal, nor once it has gone', async () => {
    const { unmount } = render(<StorageFullNotice />);
    for (const body of [{ error: 'forbidden' }, null, 'no', { error: 'storage_full' }]) {
      answer(403, body);
      await write();
    }
    unmount();
    answer(403, { error: 'storage_full', reason: 'yours', message: 'x' });
    await write();
    expect(toast.warning).not.toHaveBeenCalled();
  });
});
