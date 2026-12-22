// @vitest-environment jsdom
// docs/specs/035-pdf-documents/redaction-and-protection.md "Its dialog": the item searches, then shows what was found;
// Remove counts a removal and says a refusal; Cancel changes nothing, never while the search or removal runs.
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HiddenInformation, PdfLiveChanges, type HiddenRemoval } from '@livedoc/pdf-documents';
import { track } from '@/lib/telemetry';
import { BAKE_FAILED_COPY } from './download-pdf';
import {
  findHiddenInformation,
  HIDDEN_CHANGED,
  HIDDEN_PICTURE_UNCUT,
  removeHiddenInformation,
  type PdfHiddenDeps,
} from './pdf-hidden-information';
import { PROTECT_REMOVE_HIDDEN } from './pdf-menus';
import { usePdfHiddenInformation } from './usePdfHiddenInformation';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
vi.mock('./pdf-hidden-information', async (actual) => ({
  ...(await actual<typeof import('./pdf-hidden-information')>()),
  findHiddenInformation: vi.fn(),
  removeHiddenInformation: vi.fn(),
}));

const DEPS = { tabId: 't1', doc: PdfLiveChanges.load() } as unknown as PdfHiddenDeps;
const REMOVAL: HiddenRemoval = { kinds: new Set(['metadata']), marks: 'remove', keepTitle: true };

function removing(deps: PdfHiddenDeps | null = DEPS) {
  const onProblem = vi.fn();
  const { result } = renderHook(() => usePdfHiddenInformation({ deps, onProblem }));
  const open = () => act(() => result.current.actions[PROTECT_REMOVE_HIDDEN]!.run());
  return { result, onProblem, open };
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});

describe('usePdfHiddenInformation', () => {
  it('offers the item only where it may remove', () => {
    expect(Object.keys(removing().result.current.actions)).toEqual([PROTECT_REMOVE_HIDDEN]);
    expect(removing(null).result.current.actions).toEqual({});
  });

  it('searches, shows what was found, and counts a removal', async () => {
    vi.mocked(findHiddenInformation).mockResolvedValueOnce(HiddenInformation.none());
    vi.mocked(removeHiddenInformation).mockResolvedValueOnce('removed');
    const r = removing();
    r.open();
    expect(r.result.current.removing.phase).toBe('finding');
    // Nothing closes the search.
    act(() => r.result.current.removing.cancel());
    expect(r.result.current.removing.phase).toBe('finding');
    await waitFor(() => expect(r.result.current.removing.phase).toBe('choosing'));
    expect(r.result.current.removing.found).toEqual(HiddenInformation.none());
    act(() => r.result.current.removing.remove(REMOVAL));
    expect(r.result.current.removing.phase).toBe('removing');
    await waitFor(() => expect(r.result.current.removing.phase).toBeNull());
    expect(removeHiddenInformation).toHaveBeenCalledWith(DEPS, REMOVAL);
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'HiddenInformationRemoved');
  });

  it.each([
    ['changed', HIDDEN_CHANGED],
    ['picture-uncut', HIDDEN_PICTURE_UNCUT],
    ['failed', BAKE_FAILED_COPY],
  ] as const)('says a removal %s, counting nothing', async (outcome, said) => {
    vi.mocked(findHiddenInformation).mockResolvedValueOnce(HiddenInformation.none());
    vi.mocked(removeHiddenInformation).mockResolvedValueOnce(outcome);
    const r = removing();
    r.open();
    await waitFor(() => expect(r.result.current.removing.phase).toBe('choosing'));
    act(() => r.result.current.removing.remove(REMOVAL));
    await waitFor(() => expect(r.onProblem).toHaveBeenCalledWith(said));
    expect(track).not.toHaveBeenCalled();
  });

  it('says a search that failed, and closes', async () => {
    vi.mocked(findHiddenInformation).mockResolvedValueOnce(null);
    const r = removing();
    r.open();
    await waitFor(() => expect(r.onProblem).toHaveBeenCalledWith(BAKE_FAILED_COPY));
    expect(r.result.current.removing.phase).toBeNull();
  });

  it('closes on Cancel, removing nothing', async () => {
    vi.mocked(findHiddenInformation).mockResolvedValueOnce(HiddenInformation.none());
    const r = removing();
    r.open();
    await waitFor(() => expect(r.result.current.removing.phase).toBe('choosing'));
    act(() => r.result.current.removing.cancel());
    expect(r.result.current.removing.phase).toBeNull();
    // A Remove after closing does nothing.
    act(() => r.result.current.removing.remove(REMOVAL));
    expect(removeHiddenInformation).not.toHaveBeenCalled();
  });
});
