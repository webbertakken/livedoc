// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BlobKey } from '@livedoc/document';
import { PdfLiveChanges } from '@livedoc/pdf-documents';
import { markBrowserAccount } from '@/lib/browser-account';
import { LiveTabRoom } from '@/lib/live-tab/live-tab-bus';
import { LIVE_TAB_COPY_DATABASES, liveTabCopies } from '@/lib/live-tab/live-tab-copies';
import { usePdfSurfaceBinding } from './usePdfSurfaceBinding';

// docs/specs/014-identity/what-a-browser-keeps.md "Unsent work": a surface binds again on a replaced stored file, and
// what it carries there is still its maker's, whoever is at the browser by then.
describe('usePdfSurfaceBinding', () => {
  beforeEach(() => {
    // jsdom's own hands back another realm's bytes, which are read as no copy of ours.
    vi.stubGlobal('structuredClone', (value: unknown) => value);
    LiveTabRoom.disconnected();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    markBrowserAccount(null);
  });

  it('keeps what is unsent as its maker’s when it binds again after they left the browser', async () => {
    markBrowserAccount('acct_ada');
    const { result } = renderHook(() =>
      usePdfSurfaceBinding({
        scope: { ownerId: 'acct_ada', documentId: 'D', tabId: 't1', shareCode: null },
        home: 'room',
        version: null,
        early: null,
        canReview: true,
        sequence: async () => false,
        offer: async () => 'unanswered',
        level: 'edit',
      }),
    );
    const state = PdfLiveChanges.encode(PdfLiveChanges.load());
    const read = (file: string) => ({
      update: state,
      stateVector: PdfLiveChanges.stateVectorOf(state),
      storedFile: file.repeat(64) as BlobKey,
    });
    const first = await result.current.bind(read('a'));
    await first.discard();
    markBrowserAccount('acct_bas');

    const again = await result.current.bind(read('b'));
    again.doc.getMap('pages').set('p:1', 'carried');
    again.close();

    const copyOf = (account: string) =>
      liveTabCopies(LIVE_TAB_COPY_DATABASES.pdf, account).read({ documentId: 'D', tabId: 't1' });
    await vi.waitFor(async () => expect(await copyOf('acct_ada')).not.toBeNull());
    expect(await copyOf('acct_bas')).toBeNull();
  });
});
