// @vitest-environment jsdom
// docs/specs/035-pdf-documents/scans.md "Writing it into the file": Include recognised text is an Editor's, dimmed
// where no page holds recognised words; it asks first, Include writes them in and is counted, a refusal or failure is
// said; Cancel changes nothing, never while including. On a signed file, Editing's question first.
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PdfCertifiedChanges, PdfLiveChanges } from '@livedoc/pdf-documents';
import { track } from '@/lib/telemetry';
import { BAKE_FAILED_COPY } from './download-pdf';
import {
  includeRecognisedText,
  INCLUDE_RECOGNISED_CHANGED,
  NO_RECOGNISED_TEXT,
  type IncludeRecognisedOutcome,
  type PdfIncludeRecognisedDeps,
} from './pdf-include-recognised';
import { INCLUDE_RECOGNISED_TEXT } from './pdf-menus';
import { usePdfIncludeRecognised } from './usePdfIncludeRecognised';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
vi.mock('./pdf-include-recognised', async (actual) => ({
  ...(await actual<typeof import('./pdf-include-recognised')>()),
  includeRecognisedText: vi.fn(),
}));

const deps = (doc = PdfLiveChanges.load()) =>
  ({ tabId: 't1', doc, storedFile: 'sha256-a' }) as unknown as PdfIncludeRecognisedDeps;

function including(given: PdfIncludeRecognisedDeps | null = deps(), holdsRecognised = true) {
  const onProblem = vi.fn();
  const { result } = renderHook(() =>
    usePdfIncludeRecognised({ deps: given, holdsRecognised, onProblem }),
  );
  const open = () => act(() => result.current.actions[INCLUDE_RECOGNISED_TEXT]!.run());
  return { result, onProblem, open };
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});

describe('usePdfIncludeRecognised', () => {
  it('offers the item only where it may include, dimmed where nothing is recognised', () => {
    expect(including(null).result.current.actions).toEqual({});
    const dimmed = including(deps(), false);
    expect(dimmed.result.current.actions[INCLUDE_RECOGNISED_TEXT]).toMatchObject({
      disabled: true,
      note: NO_RECOGNISED_TEXT,
    });
    dimmed.open();
    expect(dimmed.result.current.including.phase).toBeNull();
  });

  it('asks first, then includes them, counted', async () => {
    vi.mocked(includeRecognisedText).mockResolvedValue('included');
    const { result, open, onProblem } = including();
    open();
    expect(result.current.including.phase).toBe('asking');
    await act(async () => result.current.including.include());
    expect(includeRecognisedText).toHaveBeenCalledOnce();
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'RecognisedTextIncluded');
    expect(onProblem).toHaveBeenLastCalledWith(null);
    expect(result.current.including.phase).toBeNull();
  });

  it.each([
    ['changed', INCLUDE_RECOGNISED_CHANGED],
    ['failed', BAKE_FAILED_COPY],
    ['none', NO_RECOGNISED_TEXT],
  ] as const)('says an outcome %s, counting nothing', async (outcome, said) => {
    vi.mocked(includeRecognisedText).mockResolvedValue(outcome as IncludeRecognisedOutcome);
    const { result, open, onProblem } = including();
    open();
    await act(async () => result.current.including.include());
    expect(onProblem).toHaveBeenLastCalledWith(said);
    expect(track).not.toHaveBeenCalled();
  });

  it('cancels while asking, never while including, nor includes unasked', async () => {
    let settle: (outcome: IncludeRecognisedOutcome) => void = () => {};
    vi.mocked(includeRecognisedText).mockReturnValue(new Promise((done) => (settle = done)));
    const { result, open } = including();
    act(() => result.current.including.include());
    expect(includeRecognisedText).not.toHaveBeenCalled();
    open();
    act(() => result.current.including.cancel());
    expect(result.current.including.phase).toBeNull();
    open();
    act(() => result.current.including.include());
    expect(result.current.including.phase).toBe('including');
    act(() => result.current.including.cancel());
    expect(result.current.including.phase).toBe('including');
    await act(async () => settle('included'));
    expect(result.current.including.phase).toBeNull();
  });
});

describe('including on a signed file', () => {
  it('asks first, and goes on to the dialog on Edit anyway', () => {
    const doc = PdfLiveChanges.load();
    PdfCertifiedChanges.hold(doc, null, 1);
    const { result, open } = including(deps(doc));
    open();
    expect(result.current.including).toMatchObject({
      phase: null,
      invalidating:
        'Editing will invalidate 1 signature. The signed version stays in version history.',
    });
    act(() => result.current.including.editAnyway());
    expect(result.current.including).toMatchObject({ phase: 'asking', invalidating: null });
  });
});
