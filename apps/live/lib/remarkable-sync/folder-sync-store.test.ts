import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  feedFolderSync,
  folderSyncName,
  folderSyncSnapshot,
  resetFolderSync,
  subscribeFolderSync,
  writeFolderSync,
} from './folder-sync-store';

// R38: a folder syncs through its own setting or the nearest one above; a change shows at once and is taken back
// when refused; the newest change on a folder is what shows.

const folder = (id: string, parentId: string | null, remarkableSync = false) => ({
  id,
  name: id.toUpperCase(),
  parentId,
  remarkableSync,
});

const tree = [folder('games', null, true), folder('td', 'games'), folder('notes', null)];

afterEach(() => {
  resetFolderSync();
  vi.restoreAllMocks();
});

const deferred = () => {
  let resolve!: () => void;
  let reject!: (e: Error) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

describe('folder sync store', () => {
  it('reads each folder’s own setting and the folder whose setting covers it', () => {
    feedFolderSync(tree);
    const snap = folderSyncSnapshot();
    expect(snap.get('games')).toEqual({ own: true, source: { id: 'games', name: 'GAMES' } });
    expect(snap.get('td')).toEqual({ own: false, source: { id: 'games', name: 'GAMES' } });
    expect(snap.get('notes')).toEqual({ own: false, source: null });
    expect(snap.get('elsewhere')).toBeUndefined();
  });

  it('tells its subscribers when the list changes', () => {
    const seen = vi.fn();
    const off = subscribeFolderSync(seen);
    feedFolderSync(tree);
    expect(seen).toHaveBeenCalledTimes(1);
    off();
    feedFolderSync([]);
    expect(seen).toHaveBeenCalledTimes(1);
  });

  it('shows a change at once, then keeps it once the api has taken it', async () => {
    feedFolderSync(tree);
    const send = deferred();
    const written = writeFolderSync('notes', true, () => send.promise);
    expect(folderSyncSnapshot().get('notes')).toMatchObject({ own: true });
    send.resolve();
    expect(await written).toBe(true);
    expect(folderSyncSnapshot().get('notes')).toMatchObject({ own: true });
    // the list agrees now, so the same list fed again shows no flicker
    feedFolderSync(tree.map((f) => (f.id === 'notes' ? { ...f, remarkableSync: true } : f)));
    expect(folderSyncSnapshot().get('notes')).toMatchObject({ own: true });
  });

  it('shows the folders inside at once too', async () => {
    feedFolderSync([folder('a', null), folder('b', 'a')]);
    const send = deferred();
    const written = writeFolderSync('a', true, () => send.promise);
    expect(folderSyncSnapshot().get('b')?.source).toEqual({ id: 'a', name: 'A' });
    send.resolve();
    await written;
  });

  it('takes a refused change back, says so in the log, and answers false', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    feedFolderSync(tree);
    const send = deferred();
    const written = writeFolderSync('notes', true, () => send.promise);
    send.reject(new Error('boom'));
    expect(await written).toBe(false);
    expect(folderSyncSnapshot().get('notes')).toMatchObject({ own: false });
    expect(warn).toHaveBeenCalledWith('[folders] remarkable sync failed', {
      folder: 'notes',
      message: 'boom',
    });
  });

  it('keeps the newest change showing when an older one is refused', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    feedFolderSync(tree);
    const first = deferred();
    const second = deferred();
    const a = writeFolderSync('notes', true, () => first.promise);
    const b = writeFolderSync('notes', false, () => second.promise);
    first.reject(new Error('nope'));
    await a;
    expect(folderSyncSnapshot().get('notes')).toMatchObject({ own: false });
    second.resolve();
    expect(await b).toBe(true);
  });

  it('keeps the newest change showing when an older one is accepted late', async () => {
    feedFolderSync(tree);
    const first = deferred();
    const second = deferred();
    const a = writeFolderSync('notes', true, () => first.promise);
    const b = writeFolderSync('notes', false, () => second.promise);
    first.resolve();
    await a;
    expect(folderSyncSnapshot().get('notes')).toMatchObject({ own: false });
    second.resolve();
    await b;
    expect(folderSyncSnapshot().get('notes')).toMatchObject({ own: false });
  });

  it('names a folder it knows', () => {
    feedFolderSync(tree);
    expect(folderSyncName('td')).toBe('TD');
    expect(folderSyncName('gone')).toBeUndefined();
  });
});
