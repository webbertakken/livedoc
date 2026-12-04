// @vitest-environment jsdom
// docs/specs/035-pdf-documents/document-tools.md "Flattening": Marks, Fields and Both open the dialog for an Editor in
// the room alone; Flatten runs once at a time, counts a flattening by what it flattened, and says any other outcome.
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { track } from '@/lib/telemetry';
import { BAKE_FAILED_COPY } from './download-pdf';
import {
  FLATTEN_CHANGED,
  flattenStoredFile,
  NOTHING_TO_FLATTEN,
  type PdfFlattenDeps,
} from './pdf-flatten';
import { FLATTEN_BOTH, FLATTEN_FIELDS, FLATTEN_MARKS } from './pdf-menus';
import { usePdfFlatten } from './usePdfFlatten';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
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

beforeEach(() => vi.clearAllMocks());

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
