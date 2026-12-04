import { describe, expect, it } from 'vitest';
import { run } from '../main';
import { EXIT } from '../output/exit-codes';
import { SyncRecord } from '../link/sync-record';
import { fakeIo } from '../testing/fake-io';

// `livedoc link merge-driver %O %A %B %P` (docs/specs/027-repositories/repository-link.md "The merge driver", The records;
// native-files.md "The sync record"): two records of one document branch keep the higher revision; anything else is
// a conflict, or, for another path, git's own text merge.

const record = (over: Partial<SyncRecord> = {}): SyncRecord => ({
  path: 'Plan.fodt',
  document: 'doc_1',
  tab: 't',
  rev: 3,
  hash: `sha256:${'aa'.repeat(32)}`,
  ...over,
});
const PATH = 'docs/.livedoc/main/doc_1.json';

function driver(base: string, ours: string, theirs: string | null, path = PATH, mergeFile = 0) {
  const tools: string[][] = [];
  const io = fakeIo({
    files: { '/work/O': base, '/work/A': ours, ...(theirs === null ? {} : { '/work/B': theirs }) },
    tool: (command, args) => {
      tools.push([command, ...args]);
      return { code: mergeFile, stdout: '' };
    },
  });
  return {
    io,
    tools,
    run: async () => {
      const before = io.err().length;
      const code = await run(['link', 'merge-driver', 'O', 'A', 'B', path], io);
      return { code, ours: io.fileMap.get('/work/A')?.data, err: io.err().slice(before) };
    },
  };
}

const text = SyncRecord.text;

describe('link merge-driver', () => {
  it('keeps the higher revision of one document branch, whichever side holds it', async () => {
    const higher = text(record({ rev: 5, hash: `sha256:${'bb'.repeat(32)}` }));
    expect(await driver(text(record()), text(record()), higher).run()).toMatchObject({
      code: EXIT.done,
      ours: higher,
    });
    expect(await driver(text(record()), higher, text(record({ rev: 4 }))).run()).toMatchObject({
      code: EXIT.done,
      ours: higher,
    });
    expect(await driver(text(record()), text(record()), text(record())).run()).toMatchObject({
      code: EXIT.done,
    });
  });

  it('is a conflict, ours kept, at equal revisions that differ, other documents or branches, or no record', async () => {
    const cases = [
      [
        text(record({ path: 'A.fodt' })),
        text(record({ path: 'B.fodt' })),
        'both at revision 3, but different',
      ],
      [
        text(record()),
        text(record({ branch: 'feature' })),
        'records of different documents or branches',
      ],
      [text(record()), '{', 'not a sync record on both sides'],
      [text(record()), null, 'not a sync record on both sides'],
    ] as const;
    for (const [ours, theirs, why] of cases) {
      const result = await driver(text(record()), ours, theirs).run();
      expect(result.code).toBe(EXIT.rejected);
      expect(result.ours).toBe(ours);
      expect(result.err).toBe(`livedoc: ${PATH}: ${why}; ours kept, resolve it by syncing again\n`);
    }
  });

  it('merges any other path as git merges text', async () => {
    const clean = driver('a', 'b', 'c', 'docs/Plan.livedoc.json');
    expect((await clean.run()).code).toBe(EXIT.done);
    expect(clean.tools[0]).toEqual([
      'git',
      'merge-file',
      '-L',
      'ours',
      '-L',
      'base',
      '-L',
      'theirs',
      '/work/A',
      '/work/O',
      '/work/B',
    ]);
    expect((await driver('a', 'b', 'c', 'notes.txt', 1).run()).code).toBe(EXIT.rejected);
  });
});
