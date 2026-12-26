// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PaneModel } from './usePaneModel';

// docs/specs/016-platform/web-performance.md "A surface that is not on screen loads when it is": a document's history
// is opened from a row's menu now and then, so its code comes with the first one opened.
const loads = vi.hoisted(() => ({ count: 0 }));
vi.mock('@/components/panels/DocumentHistoryDialog', () => {
  loads.count += 1;
  return {
    DocumentHistoryDialog: ({ open, documentName }: { open: boolean; documentName: string }) =>
      open ? <div role="dialog" aria-label={`History of ${documentName}`} /> : <i>closed</i>,
  };
});
vi.mock('@/lib/lazy-part-registry', () => ({
  registerPart: () => {},
  prefetchParts: async () => {},
}));
vi.mock('./ExplorerContext', () => ({ useExplorer: () => ({ ownerId: 'me' }) }));
vi.mock('./useDocumentEntryFor', () => ({ useExplorerDocumentsById: () => new Map() }));
vi.mock('./views', () => ({ SharedList: () => null, SkeletonRows: () => null }));

import { PaneHistoryDialog } from './PaneHistoryDialog';

const paneWith = (historyFor: { id: string; name: string } | null) =>
  ({ historyFor, closeHistory: vi.fn() }) as unknown as PaneModel;

describe('PaneHistoryDialog', () => {
  afterEach(cleanup);

  it('loads with the first history opened, and stays to close as any dialog does', async () => {
    const view = render(<PaneHistoryDialog pane={paneWith(null)} />);
    await act(async () => {});
    expect(loads.count).toBe(0);
    expect(view.container.innerHTML).toBe('');

    view.rerender(<PaneHistoryDialog pane={paneWith({ id: 'd1', name: 'Roadmap' })} />);
    expect(await screen.findByRole('dialog', { name: 'History of Roadmap' })).toBeTruthy();
    expect(loads.count).toBe(1);

    view.rerender(<PaneHistoryDialog pane={paneWith(null)} />);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('closed')).toBeTruthy();
  });
});
