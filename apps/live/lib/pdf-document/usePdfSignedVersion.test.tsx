// @vitest-environment jsdom
// docs/specs/035-pdf-documents/signing.md "The signatures panel": View signed version reads the stored file in this
// browser and shows its first bytes, as many as the signature covers; one that can't be read says so. Telemetry
// `Pdf · Opened · SignedVersion`; fingerprints `[pdf] signed-version-opened`, `[pdf] signed-version-failed`.
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FileSignature } from '@livedoc/pdf-documents';
import { PDF_SIGNATURES_COPY } from './pdf-signatures';
import { usePdfSignedVersion } from './usePdfSignedVersion';

const logged = vi.hoisted(() => ({ debugLog: vi.fn() }));
const telemetry = vi.hoisted(() => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => logged);
vi.mock('@/lib/telemetry', () => telemetry);

const SCOPE = { ownerId: 'o', documentId: 'd', tabId: 't', shareCode: null };
const STORED = Uint8Array.from([1, 2, 3, 4, 5, 6]);
const signature = (signedBytes: number | null) =>
  ({
    encoding: 'ETSI.CAdES.detached',
    time: 'D:20261121140203Z',
    reason: '',
    covers: signedBytes === null ? 'unknown' : 'earlier-state',
    signedBytes,
    certifies: null,
    signer: null,
    check: 'intact',
    timeStamp: null,
    verificationInformation: false,
    field: null,
  }) satisfies FileSignature;

beforeEach(() => {
  logged.debugLog.mockClear();
  telemetry.track.mockClear();
});

describe('opening a signed version', () => {
  it('shows the stored file’s first bytes the signature covers, logged and counted, until Back', async () => {
    const onProblem = vi.fn();
    const { result } = renderHook(() =>
      usePdfSignedVersion({ readStored: async () => STORED.slice(), onProblem }),
    );
    expect(result.current.shown).toBeNull();
    await act(() => result.current.open(signature(4)));
    const shown = result.current.shown!;
    expect(shown.line).toMatch(/^No signer can be shown · .+ · Read only$/);
    const read = await shown.version.deps.loadState(SCOPE);
    expect(await shown.version.deps.readBlob(SCOPE, read.storedFile)).toEqual(
      Uint8Array.from([1, 2, 3, 4]),
    );
    expect(logged.debugLog).toHaveBeenCalledWith('[pdf] signed-version-opened bytes=4');
    expect(telemetry.track).toHaveBeenCalledWith('Pdf', 'Opened', 'SignedVersion');
    expect(onProblem).not.toHaveBeenCalled();
    act(() => result.current.close());
    expect(result.current.shown).toBeNull();
  });

  it('says so where the stored file can’t be read, or the covering passes it', async () => {
    const onProblem = vi.fn();
    const { result, rerender } = renderHook(
      ({ readStored }) => usePdfSignedVersion({ readStored, onProblem }),
      {
        initialProps: {
          readStored: async (): Promise<Uint8Array<ArrayBuffer>> => {
            throw new Error('offline');
          },
        },
      },
    );
    await act(() => result.current.open(signature(4)));
    expect(logged.debugLog).toHaveBeenCalledWith(
      '[pdf] signed-version-failed reason=Error: offline',
    );
    rerender({ readStored: async () => STORED.slice() });
    await act(() => result.current.open(signature(99)));
    expect(logged.debugLog).toHaveBeenCalledWith('[pdf] signed-version-failed reason=no_range');
    expect(onProblem).toHaveBeenCalledTimes(2);
    expect(onProblem).toHaveBeenCalledWith(PDF_SIGNATURES_COPY.versionFailed);
    expect(result.current.shown).toBeNull();
    expect(telemetry.track).not.toHaveBeenCalled();
  });

  it('opens nothing before the stored file is known', async () => {
    const onProblem = vi.fn();
    const { result } = renderHook(() => usePdfSignedVersion({ readStored: null, onProblem }));
    await act(() => result.current.open(signature(4)));
    expect(result.current.shown).toBeNull();
    expect(onProblem).not.toHaveBeenCalled();
  });
});
