// @vitest-environment node
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Tab } from '@livedoc/document';
// Transformed once, before the clock of the first case runs.
import './offline-backend';
import type { OfflineDocumentRecord } from './offline-store';
import { testRecord as rec, testTab as tab } from './offline-test-utils';

// docs/specs/006-document/offline-mode.md "Durability honesty": the browser is asked to keep this site's storage with
// the first document in This Browser that holds something. Each case is a page of its own.
const persist = vi.fn(async () => true);

async function page() {
  vi.resetModules();
  return (await import('./offline-backend')).offlineBackend();
}

const drawn = (id = 't1'): Tab => ({ ...tab(id), elements: [{ id: 'e1' }] }) as unknown as Tab;

beforeEach(() => {
  persist.mockClear();
  vi.stubGlobal('navigator', {
    storage: { persist, persisted: async () => false },
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('a document in This Browser asks the browser to keep it', () => {
  it('not while it is empty', async () => {
    const store = await page();
    await store.put(rec({ id: 'empty', tabs: [tab('t1')] }));
    await store.update('empty', (r) => r && { ...r, name: 'Renamed' });
    expect(persist).not.toHaveBeenCalled();
  });

  it('as the first thing drawn on it is saved, and once a page', async () => {
    const store = await page();
    await store.put(rec({ id: 'drawn', tabs: [tab('t1')] }));
    await store.updateTab('drawn', 't1', (meta) => meta && { meta, tab: drawn() });
    await store.updateTab('drawn', 't1', (meta) => meta && { meta, tab: drawn() });
    await vi.waitFor(() => expect(persist).toHaveBeenCalledTimes(1));
  });

  const states = { state: new Uint8Array([1]), savedAt: 1 };
  it.each<[string, Partial<OfflineDocumentRecord>]>([
    ['made from a template', { tabs: [drawn()] }],
    ['a written text document', { textDocuments: [{ tabId: 't1', ...states }] }],
    ['a marked PDF', { pdfDocuments: [{ tabId: 't1', ...states }] }],
    ['a filled sheet', { sheets: [{ cells: [{ r: 0, c: 0, i: '1' }] }] as never }],
    ['a plan’s items', { items: [{ id: 'i1' }] as never }],
  ])('as it is stored whole: %s', async (name, holding) => {
    const store = await page();
    await store.put(rec({ id: name, tabs: [tab('t1')], ...holding }));
    await vi.waitFor(() => expect(persist).toHaveBeenCalledTimes(1));
  });

  it('as an update gives it something, and never for one it deletes', async () => {
    const store = await page();
    await store.put(rec({ id: 'later', tabs: [tab('t1')] }));
    await store.update('later', () => 'delete');
    expect(persist).not.toHaveBeenCalled();
    await store.put(rec({ id: 'later', tabs: [tab('t1')] }));
    await store.update('later', (r) => r && { ...r, tabs: [drawn()] });
    await vi.waitFor(() => expect(persist).toHaveBeenCalledTimes(1));
  });

  it('without holding the save up for the answer', async () => {
    persist.mockReturnValueOnce(new Promise(() => {}));
    const store = await page();
    await store.put(rec({ id: 'prompted', tabs: [drawn()] }));
    expect(await store.get('prompted')).toBeDefined();
  });
});
