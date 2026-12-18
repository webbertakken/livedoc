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
  const goToPage = vi.fn();
  // Reading a third of the way down a page, a tenth across.
  const placeInView = () => ({ index: 0, across: 0.1, down: 0.3 });
  let returned: ((place: PdfUndoPlace) => void) | null = null;
  const undo = {
    onReturn: (listener: (place: PdfUndoPlace) => void) => {
      returned = listener;
      return () => {};
    },
  };
  const hook = renderHook(
    ({ pages, page }) =>
      usePdfPageFollow({ undo, pages, view: { page, showPage, goToPage, placeInView } }),
    { initialProps: { pages, page } },
  );
  return { hook, showPage, goToPage, returnTo: (place: PdfUndoPlace) => returned?.(place) };
}

describe('usePdfPageFollow', () => {
  it('keeps the view where it was reading, on its page, as the pages are put in another order', () => {
    const { hook, goToPage } = follow(named(a, b, c), 1);
    hook.rerender({ pages: named(b, c, a), page: 1 });
    expect(goToPage).toHaveBeenLastCalledWith(0, { across: 0.1, down: 0.3 });
  });

  it('moves nothing while the pages stay as they are, or the page stays where it was', () => {
    const { hook, goToPage } = follow(named(a, b, c), 1);
    hook.rerender({ pages: named(a, b, c), page: 2 });
    hook.rerender({ pages: named(b, a, c), page: 2 });
    expect(goToPage).not.toHaveBeenCalled();
  });

  it('brings a page followed into view, keeps its top as it lands, and follows a step returned', () => {
    const { hook, showPage, goToPage, returnTo } = follow(named(a, b, c), 0);
    hook.result.current(c);
    expect(showPage).toHaveBeenLastCalledWith(2);
    hook.rerender({ pages: named(c, a, b), page: 0 });
    expect(goToPage).toHaveBeenLastCalledWith(0, { across: 0, down: 0 });
    returnTo({ page: b });
    expect(showPage).toHaveBeenLastCalledWith(2);
    hook.result.current(PageName.ofObject(99));
    expect(showPage).toHaveBeenCalledTimes(2);
  });
});
