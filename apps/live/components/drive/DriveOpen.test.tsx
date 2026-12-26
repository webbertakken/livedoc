// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { OpenWithOutcome } from '@/lib/drive/open-with-state';

// docs/specs/022-drive-mirror/drive-mirror.md "Open with".

const mocks = vi.hoisted(() => ({
  resolve: vi.fn<(state: unknown) => Promise<unknown>>(),
  importCopy: vi.fn<(state: unknown, reason: unknown) => Promise<string>>(),
  openWithInBrowser: vi.fn(),
  warn: vi.fn(),
}));

vi.mock('@/hooks/persistence/useAccountApiBootstrap', () => ({
  useAccountApiBootstrap: () => ({ authLoaded: true, isSignedIn: true, accountId: 'account' }),
}));
vi.mock('./drive-mirror-context', () => ({
  useDriveMirror: () => ({ mode: 'broker', status: { state: 'idle' }, connect: vi.fn() }),
}));
vi.mock('@/lib/api/drive', () => ({ apiDriveToken: async () => ({ accessToken: 'token' }) }));
vi.mock('@/lib/drive/open-with-browser', () => ({ openWithInBrowser: mocks.openWithInBrowser }));
vi.mock('@/lib/drive/log', () => ({ driveWarn: mocks.warn, driveLog: vi.fn() }));
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));

import { DriveOpen } from './DriveOpen';

const FILE = 'a-file-of-somebody-else';
const offered: OpenWithOutcome = { kind: 'import', reason: 'no-access', name: 'Their roadmap' };

beforeEach(() => {
  const state = encodeURIComponent(JSON.stringify({ ids: [FILE], action: 'open' }));
  window.history.replaceState(null, '', `/drive/open?state=${state}`);
  mocks.openWithInBrowser.mockReturnValue({ resolve: mocks.resolve, importCopy: mocks.importCopy });
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('DriveOpen', () => {
  it('reads the file with the account and its token, and offers a copy of what is not yours', async () => {
    mocks.resolve.mockResolvedValue(offered);
    render(<DriveOpen />);
    expect(await screen.findByRole('heading', { name: 'Their roadmap' })).toBeTruthy();
    expect(mocks.openWithInBrowser).toHaveBeenCalledWith('account', 'token');
    expect(mocks.resolve).toHaveBeenCalledWith({ fileId: FILE });
  });

  it('says so when the copy cannot be made', async () => {
    mocks.resolve.mockResolvedValue(offered);
    mocks.importCopy.mockRejectedValue(new Error('not json'));
    render(<DriveOpen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Import a copy' }));
    expect(await screen.findByRole('heading', { name: /copy couldn.t be made/ })).toBeTruthy();
    expect(mocks.importCopy).toHaveBeenCalledWith({ fileId: FILE }, 'no-access');
  });

  it('says so, and logs why, when what reads the file does not load', async () => {
    mocks.openWithInBrowser.mockImplementation(() => {
      throw new Error('chunk failed');
    });
    render(<DriveOpen />);
    expect(await screen.findByRole('heading', { name: /can.t be opened in LiveDoc/ })).toBeTruthy();
    await waitFor(() =>
      expect(mocks.warn).toHaveBeenCalledWith('open-with-failed', { error: 'chunk failed' }),
    );
  });
});
