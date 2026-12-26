// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createLinkCard, createShape, type Element, type Tab } from '@livedoc/document';

vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
const api = vi.hoisted(() => ({ apiUnfurl: vi.fn() }));
vi.mock('@/lib/api-client', () => api);
const store = vi.hoisted(() => ({ isOfflineId: vi.fn(async (id: string) => id === 'local') }));
vi.mock('@/lib/offline/offline-ids', () => store);

import { useElementLinks } from './useElementLinks';

const linkCard: Element = { ...createLinkCard(0, 0), id: 'card' };
const square: Element = { ...createShape('square', 0, 0), id: 'box' };

function links(selected: string, documentId: string | null = 'cloud', card: Element = linkCard) {
  const tab: Tab = { id: 't', name: 'Tab', elements: [card, square] };
  return renderHook(() =>
    useElementLinks({
      documentId,
      currentSelectionIds: () => new Set([selected]),
      commit: () => {},
      tabs: [tab],
      setActiveId: () => {},
      setSelectedId: () => {},
      setEditingId: () => {},
      setFormatSourceId: () => {},
      openDocument: () => {},
    }),
  ).result.current;
}

// docs/specs/009-elements/link-cards.md "Fetching the preview": only a link card draws a preview, so only a link
// card's URL is sent to the unfurl endpoint.
describe('useElementLinks unfurl', () => {
  beforeEach(() => {
    api.apiUnfurl.mockReset();
    api.apiUnfurl.mockResolvedValue(null);
  });

  it('fetches a preview for a URL set on a link card', async () => {
    links('card').applyElementLink({ kind: 'url', url: 'https://example.com' });
    await vi.waitFor(() => expect(api.apiUnfurl).toHaveBeenCalledWith('https://example.com'));
  });

  it('sends no address set in a document in This Browser, nor in one not yet known to be elsewhere', async () => {
    links('card', 'local').applyElementLink({ kind: 'url', url: 'https://example.com/reset?t=1' });
    links('card', null).applyElementLink({ kind: 'url', url: 'https://example.com/reset?t=1' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(api.apiUnfurl).not.toHaveBeenCalled();
  });

  it('sends none when the browser cannot say where the document lives', async () => {
    store.isOfflineId.mockRejectedValueOnce(new Error('IndexedDB refused'));
    links('card').applyElementLink({ kind: 'url', url: 'https://example.com' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(api.apiUnfurl).not.toHaveBeenCalled();
  });

  it('fetches the preview of a card in This Browser when the person asks for it', () => {
    const card: Element = { ...linkCard, link: { kind: 'url', url: 'https://example.com' } };
    links('card', 'local', card).fetchLinkPreview('card');
    expect(api.apiUnfurl).toHaveBeenCalledExactlyOnceWith('https://example.com');
  });

  it('sends no request for a URL linked from any other element', async () => {
    links('box').applyElementLink({ kind: 'url', url: 'https://example.com' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(api.apiUnfurl).not.toHaveBeenCalled();
  });
});

// docs/specs/034-text-documents/objects.md "A drawing tab": a link naming a drawing tab opens its text document tab.
describe('useElementLinks following a link', () => {
  it('opens a drawing tab’s text document tab, and a listed tab itself', () => {
    const setActiveId = vi.fn();
    const tabs: Tab[] = [
      { id: 'w', name: 'Notes', kind: 'text-document', elements: [] },
      { id: 'd', name: 'Drawing 1', drawingOf: 'w', elements: [] },
      { id: 'b', name: 'Board', elements: [] },
    ];
    const { result } = renderHook(() =>
      useElementLinks({
        documentId: 'cloud',
        currentSelectionIds: () => new Set(),
        commit: () => {},
        tabs,
        setActiveId,
        setSelectedId: () => {},
        setEditingId: () => {},
        setFormatSourceId: () => {},
        openDocument: () => {},
      }),
    );
    result.current.followLink({ kind: 'tab', tabId: 'd' });
    result.current.followLink({ kind: 'element', tabId: 'b', elementId: 'x' });
    expect(setActiveId.mock.calls).toEqual([['w'], ['b']]);
  });
});
