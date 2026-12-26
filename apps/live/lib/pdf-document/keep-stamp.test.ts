// docs/specs/035-pdf-documents/custom-stamps.md "Where they are kept": a guest's stamps and signatures, and those kept
// from a document in This Browser, are this browser's alone, read, changed and forgotten here with no request, until the
// person moves them to their account.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BlobKey } from '@livedoc/document';
import {
  PDF_KEPT_SIGNATURES,
  type CustomStampInput,
  type CustomStampRecord,
} from '@livedoc/pdf-documents';
import { ApiError } from '@/lib/api/core';

const api = vi.hoisted(() => ({
  apiListCustomStamps: vi.fn(),
  apiReadCustomStampPicture: vi.fn(),
  apiCreateCustomStamp: vi.fn(),
  apiUpdateCustomStamp: vi.fn(),
  apiDeleteCustomStamp: vi.fn(),
  apiRenameCustomStampCategory: vi.fn(),
  apiDeleteCustomStampCategory: vi.fn(),
}));
const sent = vi.hoisted(() => ({ sendBlob: vi.fn() }));
const held = vi.hoisted(() => new Map<string, Uint8Array>());
const blobs = vi.hoisted(() => ({
  keepForDocument: vi.fn(async (key: string, bytes: Uint8Array) => void held.set(key, bytes)),
  keepRead: vi.fn(async () => {}),
  read: vi.fn(async (key: string) => held.get(key) ?? null),
  readKept: vi.fn(async (key: string) => held.get(key) ?? null),
  forgetUnnamed: vi.fn(async () => {}),
}));
const store = vi.hoisted(() => new Map<string, string>());
vi.mock('@/lib/api/custom-stamps', () => api);
vi.mock('@/lib/blob-store/send-blob', () => sent);
vi.mock('@/lib/offline/offline-blobs', () => ({ thisBrowserBlobs: () => blobs }));
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

const { offlineStamps } = await import('@/lib/offline/offline-stamps');
const { keepStamp, moveStampsToAccount } = await import('./keep-stamp');
const stamps = await import('./custom-stamps');
const manage = await import('./manage-custom-stamps');
const { makeSignature, removeSignature } = await import('./make-signature');

const BYTES = new Uint8Array([1, 2, 3]);
const KEY = 'cd'.repeat(32) as BlobKey;
const input = (n: number, over: Partial<CustomStampInput> = {}): CustomStampInput => ({
  id: `custom-0b7c3c2e-5a8f-4f21-9a43-1f2d3e4c5b${n + 10}`,
  name: `Stamp ${n}`,
  category: 'Accounts',
  picture: { key: KEY, type: 'png', width: 8, height: 4 },
  natural: { width: 6, height: 3 },
  ...over,
});
const requests = () => [...Object.values(api), sent.sendBlob].flatMap((fn) => fn.mock.calls);

beforeEach(() => {
  vi.clearAllMocks();
  held.clear();
  store.clear();
  stamps.resetCustomStamps();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  });
  vi.stubGlobal('window', globalThis);
  api.apiListCustomStamps.mockResolvedValue([]);
  api.apiCreateCustomStamp.mockImplementation(async (_owner: string, made: CustomStampInput) => ({
    ...made,
    createdAt: 5,
    updatedAt: 5,
  }));
});

describe('a stamp kept in this browser', () => {
  it('keeps a ticked signature with no request, and removes it with none', async () => {
    const picture = {
      bytes: BYTES,
      type: 'png' as const,
      width: 60,
      height: 20,
      natural: { width: 45, height: 15 },
      scaled: false,
      source: 'png' as const,
      pages: null,
    };
    const made = await makeSignature('ada', { kind: 'signature', picture, keep: true }, 'browser');
    expect(made).toMatchObject({ ok: true, stamp: { signing: 'signature' } });
    expect(offlineStamps()).toMatchObject([{ signing: 'signature', name: 'Signature' }]);
    expect(stamps.customStampsOf('ada').stamps).toHaveLength(1);
    expect(await removeSignature('ada', offlineStamps()[0]!)).toEqual({ ok: true });
    expect(offlineStamps()).toEqual([]);
    expect(blobs.forgetUnnamed).toHaveBeenCalled();
    expect(requests()).toEqual([]);
  });

  it('is listed beside those LiveDoc keeps, also when LiveDoc does not answer', async () => {
    await keepStamp('ada', input(1), BYTES, 'browser');
    api.apiListCustomStamps.mockResolvedValue([{ ...input(2), createdAt: 1, updatedAt: 1 }]);
    stamps.loadCustomStamps('ada');
    const names = () => stamps.customStampsOf('ada').stamps.map((s) => s.name);
    await vi.waitFor(() => expect(names()).toEqual(['Stamp 1', 'Stamp 2']));
    stamps.resetCustomStamps();
    api.apiListCustomStamps.mockRejectedValue(new Error('offline'));
    stamps.loadCustomStamps('ada');
    await vi.waitFor(() => expect(stamps.customStampsOf('ada').phase).toBe('failed'));
    expect(names()).toEqual(['Stamp 1']);
  });

  it('never asks LiveDoc for a picture this browser lost', async () => {
    const stamp = await keepStamp('ada', input(1), BYTES, 'browser');
    held.clear();
    await expect(stamps.customStampPicture('ada', stamp)).rejects.toMatchObject({
      code: 'blob_missing',
    });
    expect(requests()).toEqual([]);
  });

  it('is renamed, moved and deleted here, its category’s name told to nobody', async () => {
    const stamp = await keepStamp('ada', input(1), BYTES, 'browser');
    stamps.rememberCustomStamp('ada', stamp);
    await manage.renameCustomStamp('ada', stamp, 'Paid');
    await manage.moveCustomStamp('ada', stamp, 'Bills');
    expect(offlineStamps()).toMatchObject([{ name: 'Paid', category: 'Bills' }]);
    await manage.renameCustomStampCategory('ada', 'Bills', 'Invoices');
    expect(stamps.customStampsOf('ada').stamps).toMatchObject([{ category: 'Invoices' }]);
    await manage.deleteCustomStampCategory('ada', 'Invoices', 1);
    expect(stamps.customStampsOf('ada').stamps).toEqual([]);
    expect(offlineStamps()).toEqual([]);
    expect(requests()).toEqual([]);
  });

  it('is held to the most of its kind', async () => {
    for (let n = 0; n < PDF_KEPT_SIGNATURES; n += 1)
      await keepStamp('ada', input(n, { signing: 'signature' }), BYTES, 'browser');
    await expect(
      keepStamp('ada', input(20, { signing: 'signature' }), BYTES, 'browser'),
    ).rejects.toMatchObject({ code: 'too_many_kept_signatures' });
    await keepStamp('ada', input(21, { signing: 'initials' }), BYTES, 'browser');
  });

  it('is not said to be kept where the browser refuses the write', async () => {
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => {
        throw new Error('quota');
      },
    });
    await expect(keepStamp('ada', input(1), BYTES, 'browser')).rejects.toThrow('quota');
    expect(blobs.forgetUnnamed).toHaveBeenCalledWith([KEY]);
  });

  it('leaves out what does not read back', () => {
    store.set('livedoc:v2:kept-stamps', JSON.stringify([{ id: 'x' }, input(1)]));
    expect(offlineStamps()).toEqual([]);
    store.set('livedoc:v2:kept-stamps', '{');
    expect(offlineStamps()).toEqual([]);
  });
});

describe('moveStampsToAccount', () => {
  it('sends each, oldest first, and keeps here the one the account does not take', async () => {
    for (const n of [1, 2, 3]) await keepStamp('ada', input(n), BYTES, 'browser');
    api.apiCreateCustomStamp.mockImplementation(async (_o: string, made: CustomStampInput) => {
      if (made.name === 'Stamp 1') throw new ApiError('make', 409, 'custom_stamp_exists');
      if (made.name === 'Stamp 2') throw new ApiError('make', 409, 'too_many_custom_stamps');
      return { ...made, createdAt: 5, updatedAt: 5 } satisfies CustomStampRecord;
    });
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await moveStampsToAccount('acct')).toBe(2);
    expect(warned).toHaveBeenCalledTimes(1);
    expect(
      api.apiCreateCustomStamp.mock.calls.map(([, made]) => (made as CustomStampInput).name),
    ).toEqual(['Stamp 1', 'Stamp 2', 'Stamp 3']);
    expect(offlineStamps().map((s) => s.name)).toEqual(['Stamp 2']);
  });
});
