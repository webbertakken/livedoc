// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PageName, PdfChange, PdfChangeset, PdfLiveChanges } from '@livedoc/pdf-documents';
import { usePdfDeletedHere } from './usePdfDeletedHere';

// docs/specs/035-pdf-documents/organising-pages.md "Together": a page deleted while someone is on it shows them "Ada
// deleted this page."; "Telemetry and observability": `[pdf] page-deleted-here`.

const { toast, debugLog } = vi.hoisted(() => ({ toast: { info: vi.fn() }, debugLog: vi.fn() }));
vi.mock('@/hooks/ui/useToast', () => ({ useToast: () => toast }));
vi.mock('@/lib/debug-log', () => ({ debugLog }));

const [page, other] = [PageName.ofObject(3), PageName.ofObject(5)];

describe('usePdfDeletedHere', () => {
  it('reads which pages stand deleted, and says who deleted the page shown', () => {
    const doc = PdfLiveChanges.load();
    PdfChangeset.apply(doc, [
      PdfChange.deletePage(page, null, 'Ada')!,
      { root: 'pages', id: other, put: { deleted: true } },
    ]);
    const { result } = renderHook(() => usePdfDeletedHere(doc));
    expect(result.current.deleted(page)).toBe(true);
    expect(result.current.deleted(PageName.ofObject(8))).toBe(false);
    result.current.onGone(page);
    expect(toast.info).toHaveBeenLastCalledWith('Ada deleted this page.');
    expect(debugLog).toHaveBeenCalledWith('[pdf] page-deleted-here');
    result.current.onGone(other);
    expect(toast.info).toHaveBeenLastCalledWith('This page was deleted.');
  });

  it('reads nothing without live changes', () => {
    toast.info.mockClear();
    const { result } = renderHook(() => usePdfDeletedHere(null));
    expect(result.current.deleted(page)).toBe(false);
    result.current.onGone(page);
    expect(toast.info).not.toHaveBeenCalled();
  });
});
