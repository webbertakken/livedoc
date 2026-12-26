// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  apiCreateFolder: vi.fn(),
  apiUpdateFolder: vi.fn(),
  apiDeleteFolder: vi.fn(),
}));
const toast = vi.hoisted(() => ({ error: vi.fn() }));
vi.mock('@/lib/api-client', () => api);
vi.mock('@/lib/telemetry', () => ({ track: vi.fn() }));
vi.mock('@/hooks/ui/useToast', () => ({ useToast: () => toast }));

import { track } from '@/lib/telemetry';
import { useTeamFolderWrites } from './useTeamFolderWrites';

// docs/specs/013-workspace/team-shared-documents.md: what any joined member may do to a team's folders.
const onWritten = vi.fn();
const writes = () =>
  renderHook(() => useTeamFolderWrites('me', { nameOf: () => 'Runbooks', onWritten })).result
    .current;

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  api.apiCreateFolder.mockImplementation(async (_owner: string, folder: object) => folder);
  api.apiUpdateFolder.mockResolvedValue({});
  api.apiDeleteFolder.mockResolvedValue(undefined);
});
afterEach(() => vi.restoreAllMocks());

describe('useTeamFolderWrites', () => {
  it('makes a folder in the team, to be named, and reads the library again', async () => {
    const made = await writes().create('t1', 'f1');
    expect(made).toMatchObject({ name: 'New folder', parentId: 'f1', teamId: 't1' });
    expect(onWritten).toHaveBeenCalledOnce();
    expect(track).toHaveBeenCalledWith('Folder', 'Created', 'Team');
  });

  it('renames, moves and deletes one', async () => {
    const { rename, move, remove } = writes();
    await rename('f1', ' Playbooks ');
    await move('f1', null);
    await remove('f1');
    expect(api.apiUpdateFolder.mock.calls).toEqual([
      ['me', 'f1', { name: 'Playbooks' }],
      ['me', 'f1', { parentId: null }],
    ]);
    expect(api.apiDeleteFolder).toHaveBeenCalledWith('me', 'f1');
    expect(onWritten).toHaveBeenCalledTimes(3);
  });

  it('says what failed, and puts the list back as the server holds it', async () => {
    api.apiUpdateFolder.mockRejectedValue(new Error('offline'));
    api.apiCreateFolder.mockRejectedValue(new Error('offline'));
    const { rename, create } = writes();
    await rename('f1', 'Playbooks');
    expect(toast.error).toHaveBeenLastCalledWith(expect.stringContaining('Runbooks'));
    expect(onWritten).toHaveBeenCalledOnce();
    expect(await create('t1', null)).toBeUndefined();
    expect(onWritten).toHaveBeenCalledOnce();
    expect(track).not.toHaveBeenCalled();
  });

  it('leaves an empty name alone', async () => {
    await writes().rename('f1', '  ');
    expect(api.apiUpdateFolder).not.toHaveBeenCalled();
  });
});
