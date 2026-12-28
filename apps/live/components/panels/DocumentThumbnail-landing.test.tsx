// @vitest-environment jsdom

// docs/specs/006-document/document-snapshots.md: a snapshot another thumbnail of the document fetched, landing after
// this one was drawn and before it asked, is shown as any other.
import { act, cleanup, render } from '@testing-library/react';
import { Profiler } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const cache = vi.hoisted(() => ({ landed: true }));
vi.mock('@/lib/thumbnail-cache', async (original) => {
  const real = await original<typeof import('@/lib/thumbnail-cache')>();
  return {
    ...real,
    peekThumbnail: (key: string) => (cache.landed ? real.peekThumbnail(key) : undefined),
  };
});
vi.mock('@/lib/api-client', () => ({
  apiFetchDocumentThumbnailUrl: async () => ({ url: 'blob:one', backgroundColor: null }),
}));

import { loadThumbnail, resetThumbnailCache } from '@/lib/thumbnail-cache';
import { DocumentThumbnail } from './DocumentThumbnail';

beforeEach(() => {
  URL.revokeObjectURL = vi.fn();
  resetThumbnailCache();
  // In view at once, and drawn for it before the snapshot has landed.
  globalThis.IntersectionObserver = class {
    private readonly tell: IntersectionObserverCallback;
    constructor(tell: IntersectionObserverCallback) {
      this.tell = tell;
    }
    observe() {
      cache.landed = false;
      this.tell([{ isIntersecting: true } as IntersectionObserverEntry], this as never);
    }
    disconnect() {}
  } as unknown as typeof IntersectionObserver;
});
afterEach(cleanup);

it('shows a snapshot that lands between its drawing and its asking', async () => {
  await loadThumbnail({
    ownerId: 'me',
    documentId: 'd1',
    version: 1,
    shareCode: null,
    appearance: 'light',
    size: 'small',
    epoch: 0,
  });
  cache.landed = false;
  await act(async () => {
    render(
      <Profiler id="thumbnail" onRender={() => (cache.landed = true)}>
        <DocumentThumbnail ownerId="me" documentId="d1" version={1} />
      </Profiler>,
    );
  });
  expect(document.querySelector('img')?.getAttribute('src')).toBe('blob:one');
});
