import { describe, expect, it } from 'vitest';
import type { VerbContext } from '@livedoc/agent-verbs';
import type { MirrorTree } from '../mirror-tree';
import type { RecordTree } from '../sync-records';
import { nativeRemoveAct, type NativeActing } from './native-acts';

// native-files.md "Sync states" with repository-link.md "Commands": a pass never removes a file edited while it
// ran, whatever removes it (the Trash, a lowered level).

function acting(): NativeActing {
  const tree = {
    readBytes: async () => new TextEncoder().encode('edited meanwhile'),
  } as unknown as MirrorTree;
  const records = { remove: async () => {} } as unknown as RecordTree;
  return {
    ctx: { log: () => {} } as unknown as VerbContext,
    host: 'https://docs.nu',
    tree,
    records,
    hashes: new Map([['Plan.fodt', `sha256:${'aa'.repeat(32)}`]]),
    remember: () => {},
    forget: () => {},
    held: new Map(),
    bases: { keep: async () => {}, find: async () => null },
  };
}

describe('nativeRemoveAct', () => {
  it('keeps a file edited during the pass, naming why it was to go', async () => {
    const remove = (reason: 'lowered' | 'trashed') =>
      nativeRemoveAct(
        acting(),
        { kind: 'native-remove', documentId: 'd', name: 'Plan', path: 'Plan.fodt', reason },
        'index',
      );
    expect(await remove('lowered')).toEqual({
      kind: 'refuse',
      documentId: 'd',
      path: 'Plan.fodt',
      reason: 'lowered-changed',
      detail: 'index',
      native: true,
    });
    expect(await remove('trashed')).toMatchObject({ reason: 'gone-changed', detail: null });
  });
});
