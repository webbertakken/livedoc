// @vitest-environment jsdom
// docs/specs/035-pdf-documents/signing.md "The visible appearance": Its graphic. None at first; a kept signature by
// its picture (initials are not offered); a PNG or JPEG chosen of at most PDF_SIGNATURE_PICTURE_MAX_BYTES, any other
// file refused in words and logged; the graphic handed to the signing as its bytes; a kept one that cannot be read
// fails the signing; reset to None.
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BlobKey } from '@livedoc/document';
import { PDF_SIGNATURE_PICTURE_MAX_BYTES, type CustomStampRecord } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { GRAPHIC_REFUSED_COPY } from './certificate-signing-copy';
import { useCertificateGraphic, type KeptGraphics } from './useCertificateGraphic';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

const PNG = Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0);
const JPEG = Uint8Array.of(0xff, 0xd8, 0xff, 0xe0, 0, 0);
const stamp = (id: string, signing: 'signature' | 'initials'): CustomStampRecord =>
  ({
    id,
    signing,
    name: signing === 'signature' ? 'Signature' : 'Initials',
    picture: { key: id.padEnd(64, '0') as BlobKey, type: 'png', width: 90, height: 30 },
  }) as CustomStampRecord;
const SIGNATURE = stamp('s1', 'signature');
const INITIALS = stamp('i1', 'initials');

function graphic(read = vi.fn(async () => PNG.slice())) {
  const kept: KeptGraphics = { stamps: [SIGNATURE, INITIALS], pictures: new Map(), read };
  return { read, ...renderHook(() => useCertificateGraphic(kept)) };
}

const fileOf = (bytes: Uint8Array, name = 'mine.png') => new File([bytes.slice()], name);

beforeEach(() => vi.clearAllMocks());

describe('useCertificateGraphic', () => {
  it('chooses none at first, and offers the kept signatures alone', async () => {
    const { result } = graphic();
    expect(result.current.graphic.choice).toEqual({ kind: 'none' });
    expect(result.current.graphic.kept).toEqual([SIGNATURE]);
    expect(await result.current.resolve()).toBeNull();
  });

  it('hands a kept signature over as its picture', async () => {
    const { result, read } = graphic();
    act(() => result.current.graphic.choose({ kind: 'kept', id: 's1' }));
    expect(await result.current.resolve()).toEqual({ type: 'png', bytes: PNG });
    expect(read).toHaveBeenCalledWith(SIGNATURE);
  });

  it('fails where a kept signature cannot be read, or is gone', async () => {
    const { result } = graphic(vi.fn(async () => Promise.reject(new Error('offline'))));
    act(() => result.current.graphic.choose({ kind: 'kept', id: 's1' }));
    await expect(result.current.resolve()).rejects.toThrow('offline');
    act(() => result.current.graphic.choose({ kind: 'kept', id: 'gone' }));
    await expect(result.current.resolve()).rejects.toThrow();
  });

  it.each([
    ['a PNG', PNG, 'png'],
    ['a JPEG', JPEG, 'jpeg'],
  ] as const)('takes %s chosen, by what its bytes are', async (_name, bytes, type) => {
    const { result } = graphic();
    await act(async () => result.current.graphic.pick(fileOf(bytes)));
    expect(result.current.graphic.choice).toEqual({
      kind: 'picture',
      name: 'mine.png',
      type,
      bytes,
    });
    expect(await result.current.resolve()).toEqual({ type, bytes });
  });

  it('refuses any other file, or one too large, in words and logged, keeping the choice', async () => {
    const { result } = graphic();
    await act(async () => result.current.graphic.pick(fileOf(Uint8Array.of(1, 2, 3), 'a.txt')));
    expect(result.current.graphic.problem).toBe(GRAPHIC_REFUSED_COPY);
    expect(result.current.graphic.choice).toEqual({ kind: 'none' });
    expect(debugLog).toHaveBeenCalledWith('[pdf] sign-refused reason=not_a_picture');
    const large = new Uint8Array(PDF_SIGNATURE_PICTURE_MAX_BYTES + 1);
    large.set(PNG);
    act(() => result.current.graphic.choose({ kind: 'kept', id: 's1' }));
    expect(result.current.graphic.problem).toBeNull();
    await act(async () => result.current.graphic.pick(fileOf(large)));
    expect(result.current.graphic.problem).toBe(GRAPHIC_REFUSED_COPY);
    expect(result.current.graphic.choice).toEqual({ kind: 'kept', id: 's1' });
  });

  it('goes back to none on reset', async () => {
    const { result } = graphic();
    await act(async () => result.current.graphic.pick(fileOf(PNG)));
    act(() => result.current.reset());
    expect(result.current.graphic).toMatchObject({ choice: { kind: 'none' }, problem: null });
  });
});
