// @vitest-environment jsdom
// docs/specs/035-pdf-documents/document-tools.md "Reducing's dialog": Reduce file size opens the dialog for an Editor alone;
// Reduce shows the rewrite, smaller or not; Keep counts a kept one by its preset and says a refusal; Cancel and close
// change nothing, never while a rewrite is made or kept. On a signed file, Editing's question first.
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  PdfCertifiedChanges,
  PdfLiveChanges,
  REDUCE_PRESET_SETTINGS,
} from '@livedoc/pdf-documents';
import { track } from '@/lib/telemetry';
import { BAKE_FAILED_COPY } from './download-pdf';
import { REDUCE_FILE_SIZE } from './pdf-menus';
import {
  keepReduced,
  REDUCE_CHANGED,
  reduceStoredFile,
  type PdfReduceDeps,
  type ReduceAttempt,
} from './pdf-reduce';
import { usePdfReduce } from './usePdfReduce';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
vi.mock('./pdf-reduce', async (actual) => ({
  ...(await actual<typeof import('./pdf-reduce')>()),
  reduceStoredFile: vi.fn(),
  keepReduced: vi.fn(),
}));

const DEPS = { tabId: 't1' } as unknown as PdfReduceDeps;
const SMALLER: ReduceAttempt = {
  outcome: 'smaller',
  preset: 'light',
  before: 4_000,
  after: 1_000,
  bytes: new Uint8Array(1),
  at: 'f',
};

function reducing(deps: PdfReduceDeps | null = DEPS) {
  const onProblem = vi.fn();
  const { result } = renderHook(() => usePdfReduce({ deps, onProblem }));
  const open = () => act(() => result.current.actions[REDUCE_FILE_SIZE]!.run());
  return { result, onProblem, open };
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});

describe('usePdfReduce', () => {
  it('offers Reduce file size only where it may reduce', () => {
    expect(Object.keys(reducing().result.current.actions)).toEqual([REDUCE_FILE_SIZE]);
    expect(reducing(null).result.current.actions).toEqual({});
  });

  it('shows a smaller rewrite, and Keep keeps it, counted by its preset', async () => {
    vi.mocked(reduceStoredFile).mockResolvedValue(SMALLER);
    vi.mocked(keepReduced).mockResolvedValue('kept');
    const { result, open, onProblem } = reducing();
    open();
    expect(result.current.reducing.phase).toBe('choosing');
    await act(async () => result.current.reducing.reduce(REDUCE_PRESET_SETTINGS.light));
    expect(reduceStoredFile).toHaveBeenCalledWith(DEPS, REDUCE_PRESET_SETTINGS.light);
    expect(result.current.reducing).toMatchObject({
      phase: 'smaller',
      result: { before: 4_000, after: 1_000 },
    });
    expect(keepReduced).not.toHaveBeenCalled();
    await act(async () => result.current.reducing.keep());
    expect(keepReduced).toHaveBeenCalledWith(DEPS, SMALLER);
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Reduced.Light');
    expect(onProblem).toHaveBeenLastCalledWith(null);
    expect(result.current.reducing).toMatchObject({ phase: null, result: null });
  });

  it('counts a kept Balanced as Balanced', async () => {
    vi.mocked(reduceStoredFile).mockResolvedValue({ ...SMALLER, preset: 'balanced' });
    vi.mocked(keepReduced).mockResolvedValue('kept');
    const { result, open } = reducing();
    open();
    await act(async () => result.current.reducing.reduce(REDUCE_PRESET_SETTINGS.balanced));
    await act(async () => result.current.reducing.keep());
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'Reduced.Balanced');
  });

  it('throws a smaller rewrite away on Cancel', async () => {
    vi.mocked(reduceStoredFile).mockResolvedValue(SMALLER);
    const { result, open } = reducing();
    open();
    await act(async () => result.current.reducing.reduce(REDUCE_PRESET_SETTINGS.light));
    act(() => result.current.reducing.cancel());
    expect(result.current.reducing.phase).toBeNull();
    expect(keepReduced).not.toHaveBeenCalled();
    expect(track).not.toHaveBeenCalled();
  });

  it('shows a rewrite no smaller with no Keep', async () => {
    vi.mocked(reduceStoredFile).mockResolvedValue({
      outcome: 'not-smaller',
      before: 1_000,
      after: 1_200,
    });
    const { result, open } = reducing();
    open();
    await act(async () => result.current.reducing.reduce(REDUCE_PRESET_SETTINGS.light));
    expect(result.current.reducing.phase).toBe('not-smaller');
    await act(async () => result.current.reducing.keep());
    expect(keepReduced).not.toHaveBeenCalled();
  });

  it('says a rewrite that could not be made, and closes', async () => {
    vi.mocked(reduceStoredFile).mockResolvedValue({ outcome: 'failed' });
    const { result, open, onProblem } = reducing();
    open();
    await act(async () => result.current.reducing.reduce(REDUCE_PRESET_SETTINGS.light));
    expect(onProblem).toHaveBeenLastCalledWith(BAKE_FAILED_COPY);
    expect(result.current.reducing.phase).toBeNull();
  });

  it.each([
    ['changed', REDUCE_CHANGED],
    ['failed', BAKE_FAILED_COPY],
  ] as const)('says a Keep that ended %s, counting nothing', async (outcome, copy) => {
    vi.mocked(reduceStoredFile).mockResolvedValue(SMALLER);
    vi.mocked(keepReduced).mockResolvedValue(outcome);
    const { result, open, onProblem } = reducing();
    open();
    await act(async () => result.current.reducing.reduce(REDUCE_PRESET_SETTINGS.light));
    await act(async () => result.current.reducing.keep());
    expect(onProblem).toHaveBeenLastCalledWith(copy);
    expect(track).not.toHaveBeenCalled();
    expect(result.current.reducing.phase).toBeNull();
  });

  it('makes one rewrite at a time, and cannot be closed while it is made', async () => {
    let finish: (attempt: ReduceAttempt) => void = () => {};
    vi.mocked(reduceStoredFile).mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const { result, open } = reducing();
    open();
    act(() => result.current.reducing.reduce(REDUCE_PRESET_SETTINGS.light));
    expect(result.current.reducing.phase).toBe('reducing');
    act(() => result.current.reducing.reduce(REDUCE_PRESET_SETTINGS.light));
    act(() => result.current.reducing.cancel());
    expect(result.current.reducing.phase).toBe('reducing');
    expect(reduceStoredFile).toHaveBeenCalledTimes(1);
    await act(async () => finish(SMALLER));
    expect(result.current.reducing.phase).toBe('smaller');
  });
});

// signing.md "Changes after a signature" (fork F8): the question before the dialog; Edit anyway goes on to it.
describe('reducing a signed file', () => {
  it('asks first, and goes on to the dialog on Edit anyway', () => {
    const doc = PdfLiveChanges.load();
    PdfCertifiedChanges.hold(doc, null, 1);
    const { result, open } = reducing({
      tabId: 't1',
      doc,
      storedFile: 'sha256-a',
    } as unknown as PdfReduceDeps);
    open();
    expect(result.current.reducing).toMatchObject({
      phase: null,
      invalidating:
        'Editing will invalidate 1 signature. The signed version stays in version history.',
    });
    act(() => result.current.reducing.editAnyway());
    expect(result.current.reducing).toMatchObject({ phase: 'choosing', invalidating: null });
    expect(track).toHaveBeenCalledWith('Pdf', 'Selected', 'InvalidateSignatures.Edit');
  });
});
