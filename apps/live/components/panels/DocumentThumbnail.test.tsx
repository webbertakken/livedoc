// @vitest-environment jsdom

// A document's snapshot thumbnail (docs/specs/006-document/document-snapshots.md): fetched once in view,
// shown when it lands, and a new version never shows the previous one's (revoked) image.

import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetAppearanceForTests, setAppearance } from '@livedoc/ui';
import { DocumentThumbnail } from './DocumentThumbnail';
import {
  forgetThumbnailsOf,
  loadThumbnail,
  peekThumbnail,
  resetThumbnailCache,
  THUMBNAIL_CACHE_MAX,
  thumbnailKey,
} from '@/lib/thumbnail-cache';

type Result = { url: string; backgroundColor: string | null } | null;
const pending: ((r: Result) => void)[] = [];
// What each fetch asked for (its options: version, share code, appearance).
const asked: unknown[] = [];
vi.mock('@/lib/api-client', () => ({
  apiFetchDocumentThumbnailUrl: (_owner: string, _id: string, opts: unknown) => {
    asked.push(opts);
    return new Promise<Result>((resolve) => pending.push(resolve));
  },
}));

beforeAll(() => {
  // Everything is in view at once.
  globalThis.IntersectionObserver = class {
    private cb: IntersectionObserverCallback;
    // The real signature, options included, so a caller passing them is calling what it calls.
    readonly options: IntersectionObserverInit | undefined;
    constructor(cb: IntersectionObserverCallback, options?: IntersectionObserverInit) {
      this.cb = cb;
      this.options = options;
    }
    observe() {
      this.cb([{ isIntersecting: true } as IntersectionObserverEntry], this as never);
    }
    disconnect() {}
    unobserve() {}
    takeRecords() {
      return [];
    }
  } as unknown as typeof IntersectionObserver;
  URL.revokeObjectURL = vi.fn();
});
beforeEach(() => {
  pending.length = 0;
  asked.length = 0;
  resetThumbnailCache();
  resetAppearanceForTests();
  localStorage.clear();
});
afterEach(() => cleanup());

const thumb = (version: number) => (
  <DocumentThumbnail ownerId="me" documentId="d1" version={version} />
);
const img = () => document.querySelector('img');
const loader = () => document.querySelector('[data-testid="thumbnail-loader"]');

describe('DocumentThumbnail', () => {
  it('shows the snapshot once it lands', async () => {
    render(thumb(1));
    expect(img()).toBeNull();
    await act(async () => pending[0]!({ url: 'blob:one', backgroundColor: '#fff' }));
    expect(img()?.getAttribute('src')).toBe('blob:one');
  });

  // folders.md "Drag-and-drop": the picture is never a drag of its own; its card or row is dragged whole.
  it('never lets its picture be dragged on its own', async () => {
    render(thumb(1));
    await act(async () => pending[0]!({ url: 'blob:one', backgroundColor: '#fff' }));
    expect(img()?.getAttribute('draggable')).toBe('false');
  });

  it('asks for the viewer’s half, and the other half when the appearance switches', async () => {
    setAppearance('light');
    render(thumb(1));
    expect(asked[0]).toMatchObject({ version: 1, appearance: 'light' });
    await act(async () => pending[0]!({ url: 'blob:light', backgroundColor: '#fbfaf7' }));
    act(() => setAppearance('dark'));
    expect(asked[1]).toMatchObject({ version: 1, appearance: 'dark' });
    // Never the light picture under dark chrome while the dark one loads.
    expect(img()).toBeNull();
    await act(async () => pending[1]!({ url: 'blob:dark', backgroundColor: '#0d121a' }));
    expect(img()?.getAttribute('src')).toBe('blob:dark');
  });

  // docs/specs/013-workspace/explorer-file-drop.md "After the drop": a picture made after the list drew asks again.
  it("asks again when its document's picture changes without a save, and shows the new one", async () => {
    render(thumb(1));
    await act(async () => pending[0]!(null));
    act(() => forgetThumbnailsOf('d1'));
    expect(asked).toHaveLength(2);
    await act(async () => pending[1]!({ url: 'blob:drawn', backgroundColor: null }));
    expect(img()?.getAttribute('src')).toBe('blob:drawn');
  });

  it('drops the previous image while a new version loads', async () => {
    const { rerender } = render(thumb(1));
    await act(async () => pending[0]!({ url: 'blob:one', backgroundColor: null }));
    rerender(thumb(2));
    expect(img()).toBeNull();
    await act(async () => pending[1]!({ url: 'blob:two', backgroundColor: null }));
    expect(img()?.getAttribute('src')).toBe('blob:two');
  });

  it('shows an empty document as undrawn at once, and never asks for its snapshot', () => {
    const { container } = render(
      <DocumentThumbnail ownerId="me" documentId="d1" version={1} empty />,
    );
    expect(pending).toHaveLength(0);
    expect(loader()).toBeNull();
    expect(container.textContent).not.toBe('');
  });

  it('asks once a document that was empty has something drawn', async () => {
    const { rerender } = render(
      <DocumentThumbnail ownerId="me" documentId="d1" version={1} empty />,
    );
    rerender(<DocumentThumbnail ownerId="me" documentId="d1" version={2} />);
    expect(pending).toHaveLength(1);
    await act(async () => pending[0]!({ url: 'blob:two', backgroundColor: null }));
    expect(img()?.getAttribute('src')).toBe('blob:two');
  });

  it('captions a document with no snapshot', async () => {
    const { container } = render(thumb(1));
    await act(async () => pending[0]!(null));
    expect(img()).toBeNull();
    expect(container.textContent).not.toBe('');
  });

  it('crossfades from the loader once the snapshot has decoded, then drops the loader', async () => {
    vi.useFakeTimers();
    try {
      render(thumb(1));
      expect(loader()).not.toBeNull();
      await act(async () => pending[0]!({ url: 'blob:one', backgroundColor: null }));
      // Fetched but not yet decoded: the picture waits, invisible, behind
      // the loader, so there is never a blank frame between the two.
      expect(img()?.className).toContain('opacity-0');
      expect(loader()).not.toBeNull();
      fireEvent.load(img()!);
      expect(img()?.className).toContain('opacity-100');
      expect(loader()).not.toBeNull();
      act(() => {
        vi.advanceTimersByTime(250);
      });
      expect(loader()).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('shows the still placeholder, not the loader, for a document with no snapshot', async () => {
    render(thumb(1));
    await act(async () => pending[0]!(null));
    expect(loader()).toBeNull();
    expect(document.body.textContent).toContain('Nothing drawn yet');
  });

  // docs/specs/029-sheets/spreadsheet.md "In the Explorer": a spreadsheet with no picture shows its grid, never a diagram.
  describe("a spreadsheet's", () => {
    const sheetThumb = (empty: boolean) => (
      <DocumentThumbnail
        ownerId="me"
        documentId="d1"
        version={1}
        empty={empty}
        glyph="spreadsheet"
      />
    );

    it('blank row shows the grid, captioned, and asks for nothing', () => {
      render(sheetThumb(true));
      expect(pending).toHaveLength(0);
      expect(document.querySelector('[data-thumbnail-glyph="spreadsheet"]')).not.toBeNull();
      expect(document.querySelector('[data-thumbnail-glyph="diagram"]')).toBeNull();
      expect(document.body.textContent).toContain('No cells yet');
    });

    it('row with no picture to show shows the grid', async () => {
      render(sheetThumb(false));
      await act(async () => pending[0]!(null));
      expect(document.querySelector('[data-thumbnail-glyph="spreadsheet"]')).not.toBeNull();
      expect(document.body.textContent).not.toContain('Nothing drawn yet');
    });
  });

  // docs/specs/035-pdf-documents/starting-and-finding.md "Finding it": a page with a folded corner and the letters PDF.
  it('shows a PDF document its page while it has no picture', async () => {
    render(
      <DocumentThumbnail ownerId="me" documentId="d1" version={1} empty={false} glyph="pdf" />,
    );
    await act(async () => pending[0]!(null));
    const glyph = document.querySelector('[data-thumbnail-glyph="pdf"]');
    expect(glyph?.textContent).toContain('PDF');
    expect(document.body.textContent).toContain('No preview yet');
    expect(document.querySelector('[data-thumbnail-glyph="diagram"]')).toBeNull();
  });

  it('marks a protected PDF with a lock and one it cannot read with a warning, in words too', async () => {
    render(
      <DocumentThumbnail
        ownerId="me"
        documentId="d1"
        version={1}
        empty={false}
        glyph="pdf-protected"
      />,
    );
    await act(async () => pending[0]!(null));
    expect(document.querySelector('[data-pdf-glyph-mark="lock"]')).not.toBeNull();
    expect(document.body.textContent).toContain('Protected');
    cleanup();
    render(
      <DocumentThumbnail
        ownerId="me"
        documentId="d2"
        version={1}
        empty={false}
        glyph="pdf-unreadable"
      />,
    );
    await act(async () => pending.at(-1)!(null));
    expect(document.querySelector('[data-pdf-glyph-mark="warning"]')).not.toBeNull();
    expect(document.body.textContent).toContain("Can't be read");
  });

  it('shows the diagram sketch for any other document', () => {
    render(<DocumentThumbnail ownerId="me" documentId="d1" version={1} empty />);
    expect(document.querySelector('[data-thumbnail-glyph="diagram"]')).not.toBeNull();
  });

  it('paints a remount straight from the cache without refetching', async () => {
    const first = render(thumb(1));
    await act(async () => pending[0]!({ url: 'blob:one', backgroundColor: null }));
    first.unmount();
    render(thumb(1));
    expect(img()?.getAttribute('src')).toBe('blob:one');
    // No crossfade from a loader that was never needed.
    expect(img()?.className).toContain('opacity-100');
    expect(loader()).toBeNull();
    expect(pending).toHaveLength(1);
  });

  it('fetches once for two thumbnails of the same document', async () => {
    render(
      <>
        {thumb(1)}
        {thumb(1)}
      </>,
    );
    expect(pending).toHaveLength(1);
    await act(async () => pending[0]!({ url: 'blob:one', backgroundColor: null }));
    expect(document.querySelectorAll('img')).toHaveLength(2);
  });

  it('keeps its picture in the cache while mounted, however many others load', async () => {
    render(thumb(1));
    await act(async () => pending[0]!({ url: 'blob:one', backgroundColor: null }));
    const others = Array.from({ length: THUMBNAIL_CACHE_MAX }, (_, i) =>
      loadThumbnail({
        ownerId: 'me',
        documentId: `other-${i}`,
        version: 1,
        shareCode: null,
        appearance: 'light',
        size: 'small',
      }),
    );
    await act(async () => {
      for (const answer of pending.slice(1)) answer({ url: 'blob:other', backgroundColor: null });
      await Promise.all(others);
    });
    const key = thumbnailKey({
      ownerId: 'me',
      documentId: 'd1',
      version: 1,
      shareCode: null,
      appearance: 'light',
      size: 'small',
    });
    expect(peekThumbnail(key)).toBeDefined();
    cleanup();
    await act(async () => {
      const late = loadThumbnail({
        ownerId: 'me',
        documentId: 'late',
        version: 1,
        shareCode: null,
        appearance: 'light',
        size: 'small',
      });
      pending.at(-1)!({ url: 'blob:late', backgroundColor: null });
      await late;
    });
    expect(peekThumbnail(key)).toBeUndefined();
  });

  // document-snapshots.md "Pictures": a large picture never makes anyone wait.
  it('shows the small picture a list has at once, and fades the large one in over it', async () => {
    const wide = <DocumentThumbnail ownerId="me" documentId="d1" version={1} wide={672} />;
    const loading = loadThumbnail({
      ownerId: 'me',
      documentId: 'd1',
      version: 1,
      shareCode: null,
      appearance: 'light',
      size: 'small',
    });
    pending[0]!({ url: 'blob:small', backgroundColor: '#0f172a' });
    await loading;
    setAppearance('light');
    const { container } = render(wide);
    const pictures = () =>
      [...container.querySelectorAll('img')].map((el) => el.getAttribute('src'));
    expect(pictures()).toEqual(['blob:small']);
    expect(loader()).toBeNull();
    expect(asked[1]).toMatchObject({ size: 'large' });
    await act(async () => pending[1]!({ url: 'blob:large', backgroundColor: '#0f172a' }));
    expect(pictures()).toEqual(['blob:small', 'blob:large']);
    vi.useFakeTimers();
    try {
      fireEvent.load(container.querySelectorAll('img')[1]!);
      act(() => void vi.runAllTimers());
      expect(pictures()).toEqual(['blob:large']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('keeps the small picture when the large one cannot be had', async () => {
    const small = loadThumbnail({
      ownerId: 'me',
      documentId: 'd1',
      version: 1,
      shareCode: null,
      appearance: 'light',
      size: 'small',
    });
    pending[0]!({ url: 'blob:small', backgroundColor: null });
    await small;
    setAppearance('light');
    render(<DocumentThumbnail ownerId="me" documentId="d1" version={1} wide={672} />);
    await act(async () => pending[1]!(null));
    expect(img()?.getAttribute('src')).toBe('blob:small');
    expect(document.body.textContent).toBe('');
  });
});
