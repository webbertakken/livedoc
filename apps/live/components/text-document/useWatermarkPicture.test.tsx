// @vitest-environment jsdom
// docs/specs/034-text-documents/page-layout.md "Watermark": an image watermark's picture drawn from the state's bytes or
// the gallery, as a picture is (objects.md "Where the bytes live"), once its media arrives; each address given back.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type * as Y from 'yjs';
import { TextDocumentState } from '@livedoc/text-documents';
import { useWatermarkPicture } from './useWatermarkPicture';

vi.mock('@/lib/debug-log', () => ({ debugLog: vi.fn() }));

let doc: Y.Doc;
const gallery = {
  gallery: vi.fn(async (id: string) => (id === 'img-1' ? 'blob:gallery' : null)),
  release: vi.fn(),
};

beforeEach(() => {
  doc = TextDocumentState.load();
  URL.createObjectURL = vi.fn(() => 'blob:bytes');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => vi.clearAllMocks());

const hook = (media: string | undefined) => {
  const liveDoc = { current: doc };
  return renderHook(() => useWatermarkPicture({ liveDoc, ready: true, media, gallery }));
};

describe('useWatermarkPicture', () => {
  it("draws the state's bytes once they arrive, and gives the address back", () => {
    const { result, unmount } = hook('k');
    expect(result.current).toBeNull();
    act(() =>
      TextDocumentState.addMedia(doc, {
        k: { mediaType: 'image/png', bytes: new Uint8Array([1, 2]) },
      }),
    );
    expect(result.current).toBe('blob:bytes');
    unmount();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:bytes');
  });

  it('draws a gallery image as the reader is served it, and releases it', async () => {
    TextDocumentState.addMedia(doc, { k: { mediaType: 'image/png', image: 'img-1' } });
    const { result, unmount } = hook('k');
    await waitFor(() => expect(result.current).toBe('blob:gallery'));
    unmount();
    expect(gallery.release).toHaveBeenCalledWith('blob:gallery');
  });

  it('draws nothing for an image the reader is not served, nor without a picture', async () => {
    TextDocumentState.addMedia(doc, { k: { mediaType: 'image/png', image: 'img-2' } });
    const { result } = hook('k');
    await waitFor(() => expect(gallery.gallery).toHaveBeenCalledWith('img-2'));
    expect(result.current).toBeNull();
    expect(hook(undefined).result.current).toBeNull();
  });
});
