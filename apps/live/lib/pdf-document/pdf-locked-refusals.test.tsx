// @vitest-environment jsdom
// docs/specs/035-pdf-documents/marks.md "Errors": a change refused for a locked mark says why, for its document alone.
import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PdfLiveChanges } from '@livedoc/pdf-documents';
import { MARK_LOCKED_COPY, PdfLockedRefusals, usePdfLockedRefusals } from './pdf-locked-refusals';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

describe('usePdfLockedRefusals', () => {
  it('says why each time its document refuses a change for a locked mark, and stops when let go', () => {
    const doc = PdfLiveChanges.load();
    const other = PdfLiveChanges.load();
    const onProblem = vi.fn<(problem: string) => void>();
    const hook = renderHook(() => usePdfLockedRefusals(doc, onProblem));
    PdfLockedRefusals.refused(other);
    expect(onProblem).not.toHaveBeenCalled();
    PdfLockedRefusals.refused(doc);
    expect(onProblem).toHaveBeenCalledWith(MARK_LOCKED_COPY);
    hook.unmount();
    PdfLockedRefusals.refused(doc);
    expect(onProblem).toHaveBeenCalledTimes(1);
  });

  it('listens to nothing without a document', () => {
    const onProblem = vi.fn<(problem: string) => void>();
    renderHook(() => usePdfLockedRefusals(null, onProblem));
    PdfLockedRefusals.refused(PdfLiveChanges.load());
    expect(onProblem).not.toHaveBeenCalled();
  });
});
