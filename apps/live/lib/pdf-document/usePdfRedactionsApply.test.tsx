// @vitest-environment jsdom
// docs/specs/035-pdf-documents/redaction-and-protection.md "Applying": the item checks, then shows what applying does;
// a redacted copy is opened and counted, this PDF redacted is counted; a refusal is said; Cancel changes nothing,
// never while checking or applying.
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PdfLiveChanges } from '@livedoc/pdf-documents';
import { track } from '@/lib/telemetry';
import { REDACT_APPLY } from './pdf-menus';
import {
  applyRedactionsAs,
  checkRedactions,
  REDACT_APPLY_COPY as COPY,
  type PdfRedactDeps,
} from './pdf-redactions-apply';
import { usePdfRedactionsApply } from './usePdfRedactionsApply';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));
vi.mock('./pdf-redactions-apply', async (actual) => ({
  ...(await actual<typeof import('./pdf-redactions-apply')>()),
  checkRedactions: vi.fn(),
  applyRedactionsAs: vi.fn(),
}));

const DEPS = {
  tabId: 't1',
  doc: PdfLiveChanges.load(),
  documentName: 'Lease',
} as unknown as PdfRedactDeps;
const CHECKED = { ok: true, applied: 3, pages: 2, widened: 0, names: 0 } as const;

function applying(deps: PdfRedactDeps | null = DEPS) {
  const onProblem = vi.fn();
  const open = vi.fn();
  const { result } = renderHook(() => usePdfRedactionsApply({ deps, onProblem, open }));
  const run = () => act(() => result.current.actions[REDACT_APPLY]!.run());
  return { result, onProblem, open, run };
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});

describe('usePdfRedactionsApply', () => {
  it('offers the item only where it may apply', () => {
    expect(Object.keys(applying().result.current.actions)).toEqual([REDACT_APPLY]);
    expect(applying(null).result.current.actions).toEqual({});
  });

  it('checks, shows what applying does, and opens and counts the redacted copy', async () => {
    vi.mocked(checkRedactions).mockResolvedValueOnce(CHECKED);
    vi.mocked(applyRedactionsAs).mockResolvedValueOnce({ outcome: 'copied', documentId: 'c1' });
    const r = applying();
    r.run();
    expect(r.result.current.applying.phase).toBe('checking');
    act(() => r.result.current.applying.cancel());
    expect(r.result.current.applying.phase).toBe('checking');
    await waitFor(() => expect(r.result.current.applying.phase).toBe('choosing'));
    expect(r.result.current.applying.checked).toEqual(CHECKED);
    expect(r.result.current.applying.documentName).toBe('Lease');
    act(() => r.result.current.applying.apply('copy', true));
    expect(r.result.current.applying).toMatchObject({ phase: 'applying', way: 'copy' });
    await waitFor(() => expect(r.result.current.applying.phase).toBeNull());
    expect(applyRedactionsAs).toHaveBeenCalledWith(DEPS, 'copy', true);
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'RedactionsApplied');
    expect(r.open).toHaveBeenCalledWith('c1');
  });

  it('counts this PDF redacted, opening nothing', async () => {
    vi.mocked(checkRedactions).mockResolvedValueOnce(CHECKED);
    vi.mocked(applyRedactionsAs).mockResolvedValueOnce({ outcome: 'redacted' });
    const r = applying();
    r.run();
    await waitFor(() => expect(r.result.current.applying.phase).toBe('choosing'));
    act(() => r.result.current.applying.apply('in-place', false));
    await waitFor(() => expect(r.result.current.applying.phase).toBeNull());
    expect(track).toHaveBeenCalledWith('Pdf', 'Changed', 'RedactionsApplied');
    expect(r.open).not.toHaveBeenCalled();
  });

  it('says a check or an apply refused, counting nothing', async () => {
    vi.mocked(checkRedactions).mockResolvedValueOnce({ ok: false, problem: COPY.none });
    const r = applying();
    r.run();
    await waitFor(() => expect(r.onProblem).toHaveBeenCalledWith(COPY.none));
    expect(r.result.current.applying.phase).toBeNull();
    vi.mocked(checkRedactions).mockResolvedValueOnce(CHECKED);
    vi.mocked(applyRedactionsAs).mockResolvedValueOnce({
      outcome: 'refused',
      problem: COPY.unsafe,
    });
    r.run();
    await waitFor(() => expect(r.result.current.applying.phase).toBe('choosing'));
    act(() => r.result.current.applying.apply('in-place', true));
    await waitFor(() => expect(r.onProblem).toHaveBeenCalledWith(COPY.unsafe));
    expect(track).not.toHaveBeenCalled();
  });

  it('closes on Cancel, applying nothing', async () => {
    vi.mocked(checkRedactions).mockResolvedValueOnce(CHECKED);
    const r = applying();
    r.run();
    await waitFor(() => expect(r.result.current.applying.phase).toBe('choosing'));
    act(() => r.result.current.applying.cancel());
    expect(r.result.current.applying.phase).toBeNull();
    act(() => r.result.current.applying.apply('copy', false));
    expect(applyRedactionsAs).not.toHaveBeenCalled();
  });
});
