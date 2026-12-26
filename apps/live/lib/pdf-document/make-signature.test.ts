// docs/specs/035-pdf-documents/signing.md "Drawn signatures": kept for reuse, or not kept; its natural size.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PDF_SIGNATURE_WIDTH_PT,
  type CustomStampInput,
  type CustomStampRecord,
} from '@livedoc/pdf-documents';
import { ApiError } from '@/lib/api/core';
import type { KeptPicture } from './custom-stamp-picture';

const api = vi.hoisted(() => ({
  apiCreateCustomStamp: vi.fn(),
  apiDeleteCustomStamp: vi.fn(),
  apiListCustomStamps: vi.fn(),
  apiReadCustomStampPicture: vi.fn(),
}));
const sent = vi.hoisted(() => ({ sendBlob: vi.fn() }));
const kept = vi.hoisted(() => ({ readKept: vi.fn(), keepRead: vi.fn() }));
const logged = vi.hoisted(() => ({ debugLog: vi.fn() }));
vi.mock('@/lib/api/custom-stamps', () => api);
vi.mock('@/lib/blob-store/send-blob', () => sent);
vi.mock('@/lib/offline/offline-blobs', () => ({ thisBrowserBlobs: () => kept }));
vi.mock('@/lib/debug-log', () => logged);

const { makeSignature, removeSignature, SIGNATURE_COPY } = await import('./make-signature');
const { customStampsOf, rememberCustomStamp, resetCustomStamps } = await import('./custom-stamps');

const ID = 'custom-0b7c3c2e-5a8f-4f21-9a43-1f2d3e4c5b6a';
const picture: KeptPicture = {
  bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47]),
  type: 'png',
  width: 600,
  height: 200,
  natural: { width: 450, height: 150 },
  scaled: false,
  source: 'png',
  pages: null,
};
const answered = (input: CustomStampInput): CustomStampRecord => ({
  ...input,
  createdAt: 1,
  updatedAt: 1,
});

beforeEach(() => {
  vi.clearAllMocks();
  resetCustomStamps();
  sent.sendBlob.mockResolvedValue({ held: false });
  kept.keepRead.mockResolvedValue(undefined);
  api.apiCreateCustomStamp.mockImplementation(async (_owner: string, input: CustomStampInput) =>
    answered(input),
  );
});

describe('makeSignature', () => {
  it('keeps one ticked as a custom stamp marked for signing, at its natural size', async () => {
    const made = await makeSignature(
      'ada',
      { kind: 'signature', picture, keep: true },
      'livedoc',
      ID,
    );
    expect(made).toMatchObject({
      ok: true,
      stamp: {
        id: ID,
        name: 'Signature',
        category: 'Signatures',
        signing: 'signature',
        natural: { width: PDF_SIGNATURE_WIDTH_PT, height: 60 },
      },
      bytes: picture.bytes,
    });
    expect(sent.sendBlob).toHaveBeenCalledOnce();
    expect(customStampsOf('ada').stamps.map((s) => s.id)).toEqual([ID]);
    expect(logged.debugLog).toHaveBeenCalledWith('[pdf] signature-kept kind=signature');
  });

  it('never sends one not kept: it is placed once, its picture held here', async () => {
    const made = await makeSignature(
      'ada',
      { kind: 'initials', picture, keep: false },
      'livedoc',
      ID,
    );
    expect(made).toMatchObject({
      ok: true,
      stamp: { id: ID, name: 'Initials', category: 'Initials', signing: 'initials' },
    });
    expect(sent.sendBlob).not.toHaveBeenCalled();
    expect(api.apiCreateCustomStamp).not.toHaveBeenCalled();
    expect(customStampsOf('ada').stamps).toEqual([]);
  });

  it.each([
    ['too_many_kept_signatures', 'signature', SIGNATURE_COPY.too_many_signatures],
    ['too_many_kept_signatures', 'initials', SIGNATURE_COPY.too_many_initials],
    ['usage_exceeded', 'signature', SIGNATURE_COPY.files_full],
    ['custom_stamp_picture_too_large', 'signature', SIGNATURE_COPY.too_large],
    ['server_error', 'signature', SIGNATURE_COPY.failed],
  ] as const)('says %s for %s in the spec’s words', async (code, kind, problem) => {
    api.apiCreateCustomStamp.mockRejectedValue(new ApiError('create custom stamp', 409, code));
    const made = await makeSignature('ada', { kind, picture, keep: true }, 'livedoc', ID);
    expect(made).toEqual({ ok: false, problem });
    expect(logged.debugLog).toHaveBeenCalledWith(
      expect.stringMatching(/^\[pdf\] signature-refused reason=/),
      expect.any(String),
    );
  });

  it('says the spec’s words for too many kept signatures', () => {
    expect(SIGNATURE_COPY.too_many_signatures).toBe(
      'You keep the most signatures LiveDoc keeps (5). Remove one in Manage signatures first.',
    );
  });
});

// signing.md "Drawn signatures": Manage signatures removes a kept one; a removal that fails says so.
describe('removeSignature', () => {
  const kept = answered({
    id: ID,
    name: 'Initials',
    category: 'Initials',
    picture: { key: 'k'.repeat(64) as never, type: 'png', width: 4, height: 4 },
    natural: { width: 72, height: 72 },
    signing: 'initials',
  });

  it('deletes it for the owner and drops it from their stamps', async () => {
    rememberCustomStamp('ada', kept);
    expect(await removeSignature('ada', kept)).toEqual({ ok: true });
    expect(api.apiDeleteCustomStamp).toHaveBeenCalledWith('ada', 'livedoc', ID);
    expect(customStampsOf('ada').stamps).toEqual([]);
    expect(logged.debugLog).toHaveBeenCalledWith('[pdf] signature-removed kind=initials');
  });

  it('keeps it and says so where the removal fails', async () => {
    rememberCustomStamp('ada', kept);
    api.apiDeleteCustomStamp.mockRejectedValue(new TypeError('offline'));
    expect(await removeSignature('ada', kept)).toEqual({
      ok: false,
      problem: 'That signature couldn’t be removed. Try again.',
    });
    expect(customStampsOf('ada').stamps).toEqual([kept]);
  });
});
