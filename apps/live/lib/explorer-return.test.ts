// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  documentExplorerPath,
  explorerReturn,
  logExplorerReturn,
  rememberExplorerPlace,
} from './explorer-return';
import { EXPLORER_LANDING_PATH } from './explorer-landing';

// docs/specs/013-workspace/explorer-structure.md "Back": going back from a document lands on the Explorer place it
// was opened from, else the document's own place, else Home.

let logs: string[];
beforeEach(() => {
  window.sessionStorage.clear();
  logs = [];
  vi.spyOn(console, 'info').mockImplementation((line: unknown) => void logs.push(String(line)));
});
afterEach(() => vi.restoreAllMocks());

describe('documentExplorerPath', () => {
  it("names a document's own place: its folder, its team's library, This Browser or My Documents", () => {
    expect(documentExplorerPath({ folderId: 'f 1', teamId: 't1', local: false })).toBe(
      '/explorer/folder?id=f%201',
    );
    expect(documentExplorerPath({ folderId: null, teamId: 't1', local: false })).toBe(
      '/explorer/team?id=t1',
    );
    expect(documentExplorerPath({ folderId: null, teamId: null, local: true })).toBe(
      '/explorer/offline',
    );
    expect(documentExplorerPath({ folderId: null, teamId: null, local: false })).toBe(
      '/explorer/all',
    );
  });
});

const explorerReturnPath = (place: Parameters<typeof explorerReturn>[0]) =>
  explorerReturn(place).path;

describe('explorerReturn', () => {
  it('goes to the Explorer place this tab showed last, address and filters as they were', () => {
    rememberExplorerPlace('/explorer/folder?id=f1&q=kind%3Apdf');
    expect(explorerReturn({ folderId: 'f2', teamId: null, local: false })).toEqual({
      path: '/explorer/folder?id=f1&q=kind%3Apdf',
      to: 'remembered',
    });
  });

  it("goes to the document's own place when this tab showed no Explorer place", () => {
    expect(explorerReturn({ folderId: 'f2', teamId: null, local: false })).toEqual({
      path: '/explorer/folder?id=f2',
      to: 'document',
    });
  });

  it('goes Home for a document this tab cannot place, and logs only when taken', () => {
    const back = explorerReturn(null);
    expect(back).toEqual({ path: EXPLORER_LANDING_PATH, to: 'home' });
    expect(logs).toEqual([]);
    logExplorerReturn(back);
    expect(logs).toEqual(['[explorer-return] to=home']);
  });

  it('remembers only Explorer addresses, never anything else', () => {
    rememberExplorerPlace('/document/abc');
    rememberExplorerPlace('https://elsewhere.example/explorer/all');
    rememberExplorerPlace('//elsewhere.example/explorer/all');
    expect(explorerReturnPath(null)).toBe(EXPLORER_LANDING_PATH);
    window.sessionStorage.setItem('livedoc:explorer-return', '/explorer/../document/x');
    expect(explorerReturnPath(null)).toBe(EXPLORER_LANDING_PATH);
  });

  it('carries on without storage, to the document or Home', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied');
    });
    expect(() => rememberExplorerPlace('/explorer/all')).not.toThrow();
    expect(explorerReturnPath(null)).toBe(EXPLORER_LANDING_PATH);
  });
});
