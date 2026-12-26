// @vitest-environment jsdom
// docs/specs/035-pdf-documents/document-tools.md "Flattening": Marks, Fields and Both open the dialog for an Editor in
// the room alone; Flatten runs once at a time, counts a flattening by what it flattened, and says any other outcome.
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PdfCertifiedChanges, PdfLiveChanges } from '@livedoc/pdf-documents';
import { debugLog } from '@/lib/debug-log';
import { track } from '@/lib/telemetry';
import { BAKE_FAILED_COPY, COMMENTS_LEFT_COPY } from './download-pdf';
import {
  FLATTEN_CHANGED,
  flattenStoredFile,
  NOTHING_TO_FLATTEN,
  type PdfFlattenDeps,
} from './pdf-flatten';
import { FLATTEN_BOTH, FLATTEN_FIELDS, FLATTEN_MARKS } from './pdf-menus';
import { usePdfFlatten } from './usePdfFlatten';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
vi.mock('./pdf-flatten', async (actual) => ({
  ...(await actual<typeof import('./pdf-flatten')>()),
  flattenStoredFile: vi.fn(),
}));

const DEPS = { tabId: 't1' } as unknown as PdfFlattenDeps;

function flattening(deps: PdfFlattenDeps | null = DEPS) {
  const onProblem = vi.fn();
  const { result } = renderHook(() => usePdfFlatten({ deps, onProblem }));
  return { result, onProblem };
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});

describe('usePdfFlatten', () => {
  it('offers Marks, Fields and Both only where it may flatten', () => {
    expect(Object.keys(flattening().result.current.actions)).toEqual([
      FLATTEN_MARKS,
      FLATTEN_FIELDS,
      FLATTEN_BOTH,
    ]);
    expect(flattening(null).result.current.actions).toEqual({});
  });

  it('asks first, then flattens what was asked with the options chosen, counted by what', async () => {
    vi.mocked(flattenStoredFile).mockResolvedValue('flattened');
    const { result, onProblem } = flattening();
    act(() => result.current.actions[FLATTEN_FIELDS]!.run());
    expect(result.current.flattening.asking).toBe('fields');
    await act(async () => result.current.flattening.flatten({ pages: [1] }));
    expect(flattenStoredFile).toHaveBeenCalledWith(DEPS, 'fields', { pages: [1] });
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Flattened.Fields');
    expect(onProblem).toHaveBeenLastCalledWith(null);
    expect(result.current.flattening).toMatchObject({ asking: null, busy: false });
  });

  it.each([
    ['nothing', NOTHING_TO_FLATTEN],
    ['changed', FLATTEN_CHANGED],
    ['comments-left', COMMENTS_LEFT_COPY],
    ['failed', BAKE_FAILED_COPY],
  ] as const)('says a flattening that ended %s, counting nothing', async (outcome, copy) => {
    vi.mocked(flattenStoredFile).mockResolvedValue(outcome);
    const { result, onProblem } = flattening();
    act(() => result.current.actions[FLATTEN_BOTH]!.run());
    await act(async () => result.current.flattening.flatten({}));
    expect(onProblem).toHaveBeenLastCalledWith(copy);
    expect(track).not.toHaveBeenCalled();
  });

  it('runs one at a time, and cannot be closed while it runs', async () => {
    let finish: (outcome: 'flattened') => void = () => {};
    vi.mocked(flattenStoredFile).mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const { result } = flattening();
    act(() => result.current.actions[FLATTEN_MARKS]!.run());
    act(() => result.current.flattening.flatten({}));
    expect(result.current.flattening.busy).toBe(true);
    act(() => result.current.flattening.flatten({}));
    act(() => result.current.flattening.cancel());
    expect(result.current.flattening.asking).toBe('marks');
    expect(flattenStoredFile).toHaveBeenCalledTimes(1);
    await act(async () => finish('flattened'));
    expect(result.current.flattening.busy).toBe(false);
  });
});

// signing.md "Changes after a signature" (fork F8): on a file with signatures, Editing's question comes before the
// dialog, saying what a rewrite invalidates; Edit anyway is kept for the stored file, Cancel changes nothing.
describe('flattening a signed file', () => {
  const signed = (count: number, certified = false) => {
    const doc = PdfLiveChanges.load();
    PdfCertifiedChanges.hold(doc, certified ? 'fields' : null, count);
    return { tabId: 't1', doc, storedFile: 'sha256-a' } as unknown as PdfFlattenDeps;
  };

  it('asks first, and Cancel changes nothing and asks again next time', () => {
    const { result } = flattening(signed(2));
    act(() => result.current.actions[FLATTEN_MARKS]!.run());
    expect(result.current.flattening).toMatchObject({
      asking: null,
      invalidating:
        'Editing will invalidate 2 signatures. The signed version stays in version history.',
    });
    act(() => result.current.flattening.keepSigned());
    expect(result.current.flattening).toMatchObject({ asking: null, invalidating: null });
    expect(track).toHaveBeenCalledWith('Pdf', 'Selected', 'InvalidateSignatures.Cancel');
    expect(debugLog).toHaveBeenCalledWith('[pdf] invalidate-signatures choice=cancel');
    act(() => result.current.actions[FLATTEN_MARKS]!.run());
    expect(result.current.flattening.invalidating).not.toBeNull();
  });

  it('goes on to the dialog on Edit anyway, and asks no more for that stored file here', () => {
    const deps = signed(1, true);
    const { result } = flattening(deps);
    act(() => result.current.actions[FLATTEN_BOTH]!.run());
    expect(result.current.flattening.invalidating).toBe(
      'Editing will invalidate 1 signature and the certification. The signed version stays in version history.',
    );
    act(() => result.current.flattening.editAnyway());
    expect(result.current.flattening).toMatchObject({ asking: 'both', invalidating: null });
    expect(track).toHaveBeenCalledWith('Pdf', 'Selected', 'InvalidateSignatures.Edit');
    const again = flattening(deps).result;
    act(() => again.current.actions[FLATTEN_FIELDS]!.run());
    expect(again.current.flattening).toMatchObject({ asking: 'fields', invalidating: null });
  });

  it('asks nothing on a file with no signature', () => {
    const { result } = flattening(signed(0));
    act(() => result.current.actions[FLATTEN_MARKS]!.run());
    expect(result.current.flattening).toMatchObject({ asking: 'marks', invalidating: null });
  });
});
