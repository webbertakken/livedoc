// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PageName } from '@livedoc/pdf-documents';
import { PDF_PAGES_HELD_KEY } from '@/lib/account-keepings';
import { browserPagesHeld, PDF_PAGES_TAKE_WAIT_MS } from './pdf-pages-held';

// docs/specs/035-pdf-documents/organising-pages.md "Moving and duplicating": held in this browser's storage, told
// between its tabs; a cut whose document never answers is let be after the wait.

const HELD = {
  id: 'hold',
  op: 'cut',
  from: { ownerId: 'ada', documentId: 'contract', tabId: 'pdf', shareCode: null, name: 'Contract' },
  pages: [PageName.ofObject(3)],
  copyOut: true,
} as const;

afterEach(() => {
  vi.useRealTimers();
  window.localStorage.clear();
});

describe("this browser's held pages", () => {
  it('keeps them in local storage, one store for the whole tab', () => {
    const store = browserPagesHeld();
    expect(browserPagesHeld()).toBe(store);
    store.hold(HELD);
    expect(JSON.parse(window.localStorage.getItem(PDF_PAGES_HELD_KEY)!)).toEqual(HELD);
  });

  it('answers that nobody took a cut once the wait is over', async () => {
    vi.useFakeTimers();
    const taking = browserPagesHeld().take(HELD);
    await vi.advanceTimersByTimeAsync(PDF_PAGES_TAKE_WAIT_MS);
    expect(await taking).toBe(false);
  });
});
