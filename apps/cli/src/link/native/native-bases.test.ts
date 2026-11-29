import { describe, expect, it } from 'vitest';
import { fakeIo } from '../../testing/fake-io';
import { SYNC_BASES_KEPT } from '../constants';
import { SyncRecord } from '../sync-record';
import { nativeBases } from './native-bases';

// native-files.md "A text document", The base: the newest SYNC_BASES_KEPT bases per tab, found by the record's hash.

const REF = { documentId: 'd', tabId: 'w' };
const bytesOf = (text: string) => new TextEncoder().encode(text);

describe('nativeBases', () => {
  it('keeps the newest bases of a tab, each once, private to this account', async () => {
    const io = fakeIo();
    const bases = nativeBases(io, '/state', '/work/docs');
    let now = 1_000;
    io.now = () => now++;
    const hashes: string[] = [];
    for (let i = 0; i < SYNC_BASES_KEPT + 2; i++) {
      const hash = await SyncRecord.hashOf(bytesOf(`v${i}`));
      hashes.push(hash);
      await bases.keep(REF, hash, async () => bytesOf(`v${i}`));
      await bases.keep(REF, hash, async () => bytesOf('never read again'));
    }
    const kept = [...io.fileMap.keys()].filter((k) => k.startsWith('/state/bases/d.w/'));
    expect(kept).toHaveLength(SYNC_BASES_KEPT);
    expect(await io.files.mode(kept[0]!)).toBe(0o600);
    const record = { document: 'd', tab: 'w', path: 'Plan.fodt' };
    expect(await bases.find({ ...record, hash: hashes[0]! })).toBeNull();
    expect(await bases.find({ ...record, hash: hashes.at(-1)! })).toEqual({
      bytes: bytesOf(`v${SYNC_BASES_KEPT + 1}`),
      source: 'kept',
    });
  });

  it('keeps nothing when the bytes are gone, and passes over a kept base whose bytes changed', async () => {
    const io = fakeIo();
    const bases = nativeBases(io, '/state', '/work/docs');
    const hash = await SyncRecord.hashOf(bytesOf('v1'));
    await bases.keep(REF, hash, async () => null);
    expect(io.fileMap.size).toBe(0);
    await bases.keep(REF, hash, async () => bytesOf('v1'));
    const [path] = [...io.fileMap.keys()];
    await io.files.writeBytes(path!, bytesOf('tampered'));
    expect(await bases.find({ document: 'd', tab: 'w', path: 'Plan.fodt', hash })).toBeNull();
  });
});
