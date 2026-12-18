// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import { PageName } from '@livedoc/pdf-documents';
import type { PdfUndoPlace } from './pdf-undo';
import { usePdfPageFollow } from './usePdfPageFollow';

// docs/specs/035-pdf-documents/organising-pages.md "Together": each person's reading position stays on the page they
// were reading, wherever it went; live-editing-and-storage.md "Undo": a step returned shows the page it was made on.

const [a, b, c] = [3, 5, 8].map(PageName.ofObject) as [PageName, PageName, PageName];
const named = (...names: PageName[]) => names.map((name) => ({ name }));

function follow(pages: { name: PageName }[], page: number) {
  const showPage = vi.fn();
  let returned: ((place: PdfUndoPlace) => void) | null = null;
  const undo = {
    onReturn: (listener: (place: PdfUndoPlace) => void) => {
      returned = listener;
      return () => {};
    },
  };
  const hook = renderHook((props) => usePdfPageFollow({ undo, showPage, ...props }), {
    initialProps: { pages, page },
  });
  return { hook, showPage, returnTo: (place: PdfUndoPlace) => returned?.(place) };
}

describe('usePdfPageFollow', () => {
  it('keeps the view on the page it showed as the pages are put in another order', () => {
    const { hook, showPage } = follow(named(a, b, c), 1);
    hook.rerender({ pages: named(b, c, a), page: 1 });
    expect(showPage).toHaveBeenLastCalledWith(0);
  });

  it('moves nothing while the pages stay as they are', () => {
    const { hook, showPage } = follow(named(a, b, c), 1);
    hook.rerender({ pages: named(a, b, c), page: 2 });
    expect(showPage).not.toHaveBeenCalled();
  });

  it('follows a page asked for to where it lands, and where a step returns', () => {
    const { hook, showPage, returnTo } = follow(named(a, b, c), 0);
    hook.result.current(c);
    expect(showPage).toHaveBeenLastCalledWith(2);
    hook.rerender({ pages: named(c, a, b), page: 2 });
    expect(showPage).toHaveBeenLastCalledWith(0);
    returnTo({ page: b });
    expect(showPage).toHaveBeenLastCalledWith(2);
    hook.result.current(PageName.ofObject(99));
    expect(showPage).toHaveBeenCalledTimes(3);
  });
});
