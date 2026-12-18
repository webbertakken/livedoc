// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PageName } from '@livedoc/pdf-documents';
import { PdfPageClipboardCopy, usePdfPageClipboard } from './usePdfPageClipboard';

// docs/specs/035-pdf-documents/organising-pages.md "Moving and duplicating": Cut, copy and paste; "Errors".

const { toast, debugLog } = vi.hoisted(() => ({
  toast: { error: vi.fn(), info: vi.fn() },
  debugLog: vi.fn(),
}));
vi.mock('@/hooks/ui/useToast', () => ({ useToast: () => toast }));
vi.mock('@/lib/debug-log', () => ({ debugLog }));

const NAMES = [3, 5, 8].map(PageName.ofObject);
const PAGES = NAMES.map((name) => ({ name }));

function clipboard(pages = PAGES) {
  const move = vi.fn();
  const duplicate = vi.fn();
  const hook = renderHook(({ shown }) => usePdfPageClipboard({ pages: shown, move, duplicate }), {
    initialProps: { shown: pages },
  });
  return { ...hook, move, duplicate };
}

beforeEach(() => {
  toast.info.mockClear();
  debugLog.mockClear();
});

describe('usePdfPageClipboard', () => {
  it('moves a cut page after the page pasted on, once', () => {
    const { result, move } = clipboard();
    act(() => result.current.hold('cut', [NAMES[0]!]));
    expect(toast.info).toHaveBeenCalledWith(
      expect.stringMatching(/^Page 1 cut\. .+V on a page puts it after that page\.$/),
    );
    expect(debugLog).toHaveBeenCalledWith('[pdf] pages-held op=cut count=1');
    act(() => result.current.paste(NAMES[2]!));
    expect(move).toHaveBeenCalledWith([NAMES[0]], 3);
    act(() => result.current.paste(NAMES[1]!));
    expect(move).toHaveBeenCalledTimes(1);
    expect(toast.info).toHaveBeenLastCalledWith(PdfPageClipboardCopy.nothingHeld);
    expect(debugLog).toHaveBeenCalledWith('[pdf] pages-refused reason=nothing-held');
  });

  it('duplicates a copied page after each page pasted on', () => {
    const { result, duplicate } = clipboard();
    act(() => result.current.hold('copy', [NAMES[1]!]));
    act(() => result.current.paste(NAMES[0]!));
    act(() => result.current.paste(NAMES[2]!));
    expect(duplicate.mock.calls).toEqual([
      [[NAMES[1]], 1],
      [[NAMES[1]], 3],
    ]);
  });

  it('leaves out a page held that has since been deleted', () => {
    const { result, rerender, duplicate } = clipboard();
    act(() => result.current.hold('copy', [NAMES[1]!]));
    rerender({ shown: [PAGES[0]!, PAGES[2]!] });
    act(() => result.current.paste(NAMES[0]!));
    expect(duplicate).not.toHaveBeenCalled();
    expect(toast.info).toHaveBeenLastCalledWith(PdfPageClipboardCopy.nothingHeld);
  });

  it('says to cut or copy first where nothing is held', () => {
    const { result } = clipboard();
    act(() => result.current.paste(NAMES[0]!));
    expect(toast.info).toHaveBeenCalledWith(PdfPageClipboardCopy.nothingHeld);
  });
});
