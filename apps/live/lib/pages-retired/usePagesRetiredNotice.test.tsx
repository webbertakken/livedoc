// @vitest-environment jsdom
// docs/specs/034-text-documents/migration.md "What a person sees": the notice once in this browser, an article's with
// Open it to its text document.
import { cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ToastActionSpec } from '@/hooks/ui/useToast';

const toast = { action: vi.fn(), info: vi.fn() };
vi.mock('@/hooks/ui/useToast', () => ({ useToast: () => toast }));
const assign = vi.fn<(href: string) => void>();
vi.mock('@/lib/app-location', () => ({
  assignAppLocation: (href: string) => {
    assign(href);
  },
}));

const { usePagesRetiredNotice } = await import('./usePagesRetiredNotice');

const article = [
  { pagesRetired: { articles: [{ title: 'Launch plan', documentId: 'text-1' }], otherPages: 0 } },
];

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('usePagesRetiredNotice', () => {
  it('says an article is a text document once, and Open it goes there', () => {
    const { rerender } = renderHook(({ tabs }) => usePagesRetiredNotice('src', tabs), {
      initialProps: { tabs: article },
    });
    rerender({ tabs: [...article] });
    expect(toast.action).toHaveBeenCalledTimes(1);
    const spec = toast.action.mock.calls[0]![0] as ToastActionSpec;
    expect(spec.message).toBe("Your article 'Launch plan' is now a text document");
    spec.actions[0]!.onSelect();
    expect(assign).toHaveBeenCalledWith('/document/text-1');
    renderHook(() => usePagesRetiredNotice('src', article));
    expect(toast.action).toHaveBeenCalledTimes(1);
  });

  it('says the pages retired where only other pages went', () => {
    renderHook(() =>
      usePagesRetiredNotice('src', [{ pagesRetired: { articles: [], otherPages: 2 } }]),
    );
    expect(toast.info).toHaveBeenCalledWith(
      "Pages mode has been retired. Your pages' content is still here on the canvas.",
    );
  });

  it('says nothing before the document is known, or for one the migration left alone', () => {
    renderHook(() => usePagesRetiredNotice(null, article));
    renderHook(() => usePagesRetiredNotice('src', [{}]));
    expect(toast.action).not.toHaveBeenCalled();
    expect(toast.info).not.toHaveBeenCalled();
  });
});
