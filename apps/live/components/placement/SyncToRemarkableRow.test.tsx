// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

// "Sync to reMarkable" in the folder menu, its marker and its words (docs/specs/020-import-export/remarkable-import.md
// "Folders that sync to the tablet", R38 to R40): the setting through the page's one store, to the api and back.

const { api, toast, track } = vi.hoisted(() => ({
  api: { apiUpdateFolder: vi.fn() },
  toast: { error: vi.fn() },
  track: vi.fn(),
}));
vi.mock('@/lib/api-client', () => api);
vi.mock('@/lib/telemetry', () => ({ track }));
vi.mock('@/hooks/ui/useToast', () => ({ useToast: () => toast }));

import { PortalMenu } from '@/components/primitives/PortalMenu';
import { feedFolderSync, resetFolderSync } from '@/lib/remarkable-sync/folder-sync-store';
import { FolderSyncMarker, markerWordsOf } from './FolderSyncMarker';
import { SyncToRemarkableRow } from './SyncToRemarkableRow';

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});

const folder = (id: string, parentId: string | null, remarkableSync = false) => ({
  id,
  name: id.toUpperCase(),
  parentId,
  remarkableSync,
});

beforeEach(() => {
  api.apiUpdateFolder.mockReset().mockResolvedValue({});
  toast.error.mockReset();
  track.mockReset();
  feedFolderSync([folder('games', null, true), folder('td', 'games'), folder('notes', null)]);
});

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
  resetFolderSync();
});

function openRow(id: string, onChosen = vi.fn()) {
  const anchor = document.createElement('button');
  document.body.append(anchor);
  render(
    <PortalMenu anchor={anchor} onClose={() => {}}>
      <SyncToRemarkableRow folder={{ id }} ownerId="owner" onChosen={onChosen} />
    </PortalMenu>,
  );
  return onChosen;
}

const row = () => screen.getByRole('menuitemcheckbox', { name: /sync to remarkable/i });

describe('SyncToRemarkableRow', () => {
  it('is unchecked on a folder that does not sync', () => {
    openRow('notes');
    expect(row().getAttribute('aria-checked')).toBe('false');
    expect(row().getAttribute('aria-disabled')).toBeNull();
  });

  it('turns the setting on at once, tells the api, closes the menu and counts it', async () => {
    const onChosen = openRow('notes');

    await act(async () => {
      fireEvent.click(row());
    });

    expect(row().getAttribute('aria-checked')).toBe('true');
    expect(api.apiUpdateFolder).toHaveBeenCalledWith('owner', 'notes', { remarkableSync: true });
    expect(onChosen).toHaveBeenCalledTimes(1);
    expect(track).toHaveBeenCalledWith('Folder', 'Changed', 'RemarkableSync');
  });

  it('turns it off on the folder whose setting it is, and counts that apart', async () => {
    openRow('games');
    expect(row().getAttribute('aria-checked')).toBe('true');

    await act(async () => {
      fireEvent.click(row());
    });

    expect(api.apiUpdateFolder).toHaveBeenCalledWith('owner', 'games', { remarkableSync: false });
    expect(track).toHaveBeenCalledWith('Folder', 'Cleared', 'RemarkableSync');
  });

  it('is checked and unavailable inside a synced folder, naming the folder it syncs through', async () => {
    openRow('td');

    expect(row().getAttribute('aria-checked')).toBe('true');
    expect(row().getAttribute('aria-disabled')).toBe('true');
    expect(row().textContent).toContain('Synced through GAMES');
    await act(async () => {
      fireEvent.click(row());
    });
    expect(api.apiUpdateFolder).not.toHaveBeenCalled();
  });

  it('puts the change back and says so when the api refuses it', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    api.apiUpdateFolder.mockRejectedValue(new Error('403'));
    openRow('notes');

    await act(async () => {
      fireEvent.click(row());
    });

    expect(row().getAttribute('aria-checked')).toBe('false');
    expect(toast.error).toHaveBeenCalledWith('Could not change “NOTES”. Try again.');
    expect(track).not.toHaveBeenCalled();
  });

  it('has no row for a folder the page’s list does not hold', () => {
    openRow('a-team-folder');
    expect(screen.queryByRole('menuitemcheckbox')).toBeNull();
  });
});

describe('FolderSyncMarker', () => {
  it('shows nothing for a folder that does not sync', () => {
    const { container } = render(<FolderSyncMarker folderId="notes" />);
    expect(container.innerHTML).toBe('');
  });

  it('marks the folder whose setting it is, and says so', () => {
    const { container } = render(<FolderSyncMarker folderId="games" />);
    expect(container.querySelector('[data-sync-marker="own"] svg')).toBeTruthy();
    expect(screen.getByText('Syncs to reMarkable')).toBeTruthy();
  });

  it('marks a folder inside it apart, naming where it syncs through', () => {
    const { container } = render(<FolderSyncMarker folderId="td" />);
    expect(container.querySelector('[data-sync-marker="inside"] svg')).toBeTruthy();
    expect(screen.getByText('Syncs to reMarkable through GAMES')).toBeTruthy();
  });

  it('leaves its words to the row when asked', () => {
    render(<FolderSyncMarker folderId="games" withWords={false} />);
    expect(screen.queryByText('Syncs to reMarkable')).toBeNull();
  });

  it('follows a change at once', async () => {
    const { container } = render(<FolderSyncMarker folderId="notes" />);
    expect(container.innerHTML).toBe('');
    await act(async () => {
      feedFolderSync([folder('notes', null, true)]);
    });
    expect(container.querySelector('[data-sync-marker="own"]')).toBeTruthy();
  });
});

describe('markerWordsOf', () => {
  it('joins the words a row has, and says nothing when it has none', () => {
    expect(markerWordsOf('Default folder for new diagrams', 'Syncs to reMarkable')).toBe(
      'Default folder for new diagrams. Syncs to reMarkable',
    );
    expect(markerWordsOf('', 'Syncs to reMarkable')).toBe('Syncs to reMarkable');
    expect(markerWordsOf('', '')).toBe('');
  });
});
