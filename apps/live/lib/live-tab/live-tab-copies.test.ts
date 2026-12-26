// @vitest-environment node
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it } from 'vitest';
import { forgetLiveTabCopies, LIVE_TAB_COPY_DATABASES, liveTabCopies } from './live-tab-copies';

// docs/specs/014-identity/what-a-browser-keeps.md "Unsent work": a change a room has not confirmed is its maker's.
const key = { documentId: 'D', tabId: 't1' };
const copy = (byte: number) => ({ ...key, update: Uint8Array.of(byte), savedAt: byte });
const of = (account: string | null) => liveTabCopies(LIVE_TAB_COPY_DATABASES.pdf, account);

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});

describe('unsent changes to a document in a shared browser', () => {
  it('are handed to nobody but the account that made them, who finds them on its return', async () => {
    await of('acct_ada').write(copy(1));

    expect(await of('acct_bas').read(key)).toBeNull();
    expect(await of(null).read(key)).toBeNull();
    expect(await of('acct_ada').read(key)).toEqual(copy(1));
  });

  it('are not replaced or dropped by another person’s on the same tab', async () => {
    await of('acct_ada').write(copy(1));
    await of('acct_bas').write(copy(2));
    await of('acct_bas').remove(key);

    expect(await of('acct_ada').read(key)).toEqual(copy(1));
  });

  it('go with a guest who signs in, and are the account’s from its next write', async () => {
    await of(null).write(copy(1));
    const adas = of('acct_ada');

    expect(await adas.read(key)).toEqual(copy(1));
    await adas.write(copy(2));

    expect(await of('acct_bas').read(key)).toBeNull();
    expect(await of('acct_ada').read(key)).toEqual(copy(2));
  });

  it('leave with a guest who signs in once the room holds them', async () => {
    await of(null).write(copy(1));
    const adas = of('acct_ada');
    await adas.read(key);
    await adas.remove(key);

    expect(await of(null).read(key)).toBeNull();
  });

  it('go from every kind’s database when the account is deleted, and nobody else’s do', async () => {
    const databases = Object.values(LIVE_TAB_COPY_DATABASES);
    for (const database of databases) {
      await liveTabCopies(database, 'acct_ada').write(copy(1));
      await liveTabCopies(database, 'acct_bas').write(copy(2));
    }

    await forgetLiveTabCopies('acct_ada');

    for (const database of databases) {
      expect(await liveTabCopies(database, 'acct_ada').read(key)).toBeNull();
      expect(await liveTabCopies(database, 'acct_bas').read(key)).toEqual(copy(2));
    }
  });
});
