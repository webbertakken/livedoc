// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// docs/specs/014-identity/auth-and-guest-access.md "Moving documents in This Browser after signing in": offered
// once signed in when this browser holds documents in This Browser, every one ticked; Move syncs each in
// turn and names any that stayed; Not Now is remembered until the count grows.

const { auth, store, convert, stamps, track } = vi.hoisted(() => {
  const auth: { authLoaded: boolean; accountId: string | null } = {
    authLoaded: true,
    accountId: 'user_1',
  };
  return {
    auth,
    store: { offlineListDocuments: vi.fn(), offlineIdCount: vi.fn() },
    convert: { saveOfflineToCloud: vi.fn() },
    stamps: { moveStampsToAccount: vi.fn() },
    track: vi.fn(),
  };
});
vi.mock('@/hooks/persistence/useAccountApiBootstrap', () => ({
  useAccountApiBootstrap: () => auth,
}));
vi.mock('@/lib/offline/offline-store', () => store);
vi.mock('@/lib/offline/offline-convert', () => convert);
vi.mock('@/lib/pdf-document/keep-stamp', () => stamps);
vi.mock('@/lib/telemetry', () => ({ track }));

import { LocalMovePrompt } from './LocalMovePrompt';

const DOCS = [
  { id: 'a', name: 'Older sketch', savedAt: Date.now() - 3_600_000 },
  { id: 'b', name: 'Kanban', savedAt: Date.now() - 60_000 },
];
const reload = vi.fn();

beforeEach(() => {
  auth.authLoaded = true;
  auth.accountId = 'user_1';
  store.offlineListDocuments.mockResolvedValue(DOCS);
  store.offlineIdCount.mockResolvedValue(DOCS.length);
  convert.saveOfflineToCloud.mockResolvedValue('x');
  stamps.moveStampsToAccount.mockResolvedValue(0);
  vi.stubGlobal('location', { ...window.location, reload });
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

const show = async (enabled?: boolean) => {
  render(<LocalMovePrompt enabled={enabled} />);
  await act(async () => {});
};

describe('LocalMovePrompt', () => {
  it('offers every document in This Browser, newest first, all ticked', async () => {
    await show();
    expect(screen.getByText('Move Documents in This Browser to Your Account?')).toBeTruthy();
    const names = screen.getAllByRole('checkbox').slice(1);
    expect(names.map((c) => (c as HTMLInputElement).checked)).toEqual([true, true]);
    expect(screen.getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      expect.stringContaining('Kanban'),
      expect.stringContaining('Older sketch'),
    ]);
    expect(track).toHaveBeenCalledWith('UI', 'Opened', 'LocalMovePrompt');
  });

  it('stays away for a guest, before auth settles, when disabled, or with nothing local', async () => {
    auth.accountId = null;
    await show();
    auth.accountId = 'user_1';
    auth.authLoaded = false;
    await show();
    auth.authLoaded = true;
    await show(false);
    expect(store.offlineListDocuments).not.toHaveBeenCalled();
    store.offlineIdCount.mockResolvedValue(0);
    await show();
    // Nothing held here: the records are never read.
    expect(store.offlineListDocuments).not.toHaveBeenCalled();
    expect(screen.queryByText('Move Documents in This Browser to Your Account?')).toBeNull();
  });

  it('moves the ticked documents into the account, then reloads', async () => {
    await show();
    fireEvent.click(screen.getByRole('checkbox', { name: /Older sketch/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Move' }));
    await waitFor(() => expect(reload).toHaveBeenCalledOnce());
    expect(convert.saveOfflineToCloud).toHaveBeenCalledExactlyOnceWith('b', 'user_1');
    expect(stamps.moveStampsToAccount).toHaveBeenCalledExactlyOnceWith('user_1');
    expect(track).toHaveBeenCalledWith('UI', 'Selected', 'LocalMovePrompt');
    expect(track).toHaveBeenCalledWith('Document', 'Moved', 'SavedToCloud');
  });

  it('ends the move though the signatures and stamps kept here could not go along', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    stamps.moveStampsToAccount.mockRejectedValue(new Error('chunk not loaded'));
    await show();
    fireEvent.click(screen.getByRole('button', { name: 'Move' }));
    await waitFor(() => expect(reload).toHaveBeenCalledOnce());
    expect(warn).toHaveBeenCalledWith(
      '[local-move] the signatures and stamps stayed in this browser',
      expect.any(Error),
    );
  });

  it('leaves the signatures and stamps here when no document moved', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    convert.saveOfflineToCloud.mockRejectedValue(new Error('offline'));
    await show();
    fireEvent.click(screen.getByRole('button', { name: 'Move' }));
    await screen.findByRole('alert');
    expect(stamps.moveStampsToAccount).not.toHaveBeenCalled();
  });

  it('names what stayed This Browser, and reloads on Done when something moved', async () => {
    convert.saveOfflineToCloud.mockImplementation(async (id: string) => {
      if (id === 'a') throw new Error('too big');
      return id;
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await show();
    fireEvent.click(screen.getByRole('button', { name: 'Move' }));
    expect((await screen.findByRole('alert')).textContent).toContain('could not be moved');
    expect(screen.getByText('Older sketch')).toBeTruthy();
    expect(reload).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(reload).toHaveBeenCalledOnce();
  });

  it('remembers Not Now until there are more documents in This Browser', async () => {
    await show();
    fireEvent.click(screen.getByRole('button', { name: 'Not Now' }));
    expect(track).toHaveBeenCalledWith('UI', 'Closed', 'LocalMovePrompt');
    expect(screen.queryByText('Move Documents in This Browser to Your Account?')).toBeNull();
    cleanup();
    await show();
    expect(screen.queryByText('Move Documents in This Browser to Your Account?')).toBeNull();
    // Not even listed while the count is no more than what was put off.
    expect(store.offlineListDocuments).toHaveBeenCalledOnce();
    store.offlineIdCount.mockResolvedValue(3);
    store.offlineListDocuments.mockResolvedValue([
      ...DOCS,
      { id: 'c', name: 'New', savedAt: Date.now() },
    ]);
    cleanup();
    await show();
    expect(screen.getByText('Move Documents in This Browser to Your Account?')).toBeTruthy();
  });
});
