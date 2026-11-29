import { describe, expect, it } from 'vitest';
import { CliError } from '../output/cli-error';
import { fakeIo } from '../testing/fake-io';
import { parseLinkFile } from './link-file';
import { SyncRecord } from './sync-record';
import { readSyncRecords, recordTree } from './sync-records';

// docs/specs/027-repositories/native-files.md "The sync record": a branch's records read from `.livedoc/`, each
// valid or partial, and written only inside it, only when their bytes change.

const link = parseLinkFile(
  '[covers]\nfolder = "f1"\n[mirror]\nlevel = "files"\ndir = "docs"\n',
  '/repo/livedoc.toml',
);
const HASH = `sha256:${'ab'.repeat(32)}`;
const rec = (document: string, path: string, extra: Partial<SyncRecord> = {}): SyncRecord => ({
  path,
  document,
  tab: 't1',
  rev: 3,
  hash: HASH,
  ...extra,
});

describe('readSyncRecords', () => {
  it('reads main’s records, each valid or partial with why, and names what it ignored', async () => {
    const io = fakeIo({
      files: {
        '/repo/.livedoc/main/d1.json': SyncRecord.text(rec('d1', 'a.fodt')),
        '/repo/.livedoc/main/d2.json': '{',
        '/repo/.livedoc/main/d3.json': SyncRecord.text(rec('other', 'c.fodt')),
        '/repo/.livedoc/main/notes.txt': 'x',
        '/repo/.livedoc/main/deeper/d4.json': SyncRecord.text(rec('d4', 'd.fodt')),
        '/repo/.livedoc/branches/feature/x/d1.json': SyncRecord.text(
          rec('d1', 'a.fodt', { branch: 'feature/x' }),
        ),
      },
    });
    const read = await readSyncRecords(io, link, null);
    expect([...read.records]).toEqual([
      ['d1', { kind: 'valid', record: rec('d1', 'a.fodt') }],
      ['d2', { kind: 'partial', path: '.livedoc/main/d2.json', reason: 'json' }],
      ['d3', { kind: 'partial', path: '.livedoc/main/d3.json', reason: 'document' }],
    ]);
    expect(read.ignored).toEqual(['.livedoc/main/deeper', '.livedoc/main/notes.txt']);
  });

  it('reads a branch’s records from its directory', async () => {
    const branched = rec('d1', 'a.fodt', { branch: 'feature/x' });
    const io = fakeIo({
      files: {
        '/repo/.livedoc/main/d1.json': SyncRecord.text(rec('d1', 'a.fodt')),
        '/repo/.livedoc/branches/feature/x/d1.json': SyncRecord.text(branched),
      },
    });
    const read = await readSyncRecords(io, link, 'feature/x');
    expect([...read.records]).toEqual([['d1', { kind: 'valid', record: branched }]]);
  });

  it('holds two records naming one path, case and all, as partial', async () => {
    const io = fakeIo({
      files: {
        '/repo/.livedoc/main/d1.json': SyncRecord.text(rec('d1', 'Notes/A.fodt')),
        '/repo/.livedoc/main/d2.json': SyncRecord.text(rec('d2', 'notes/a.fodt')),
        '/repo/.livedoc/main/d3.json': SyncRecord.text(rec('d3', 'b.fodt')),
      },
    });
    const read = await readSyncRecords(io, link, null);
    expect(read.records.get('d1')).toEqual({
      kind: 'partial',
      path: '.livedoc/main/d1.json',
      reason: 'path',
    });
    expect(read.records.get('d2')?.kind).toBe('partial');
    expect(read.records.get('d3')?.kind).toBe('valid');
  });

  it('skips a record removed between the listing and its read', async () => {
    const io = fakeIo({
      files: { '/repo/.livedoc/main/d1.json': SyncRecord.text(rec('d1', 'a.fodt')) },
    });
    const read = io.files.read;
    io.files.read = async (path) => (path.endsWith('d1.json') ? null : read(path));
    expect((await readSyncRecords(io, link, null)).records.size).toBe(0);
  });

  it('reads none when there is no .livedoc directory, and never follows a link', async () => {
    expect((await readSyncRecords(fakeIo(), link, null)).records.size).toBe(0);
    const io = fakeIo({ links: { '/repo/.livedoc/main/d1.json': '/etc/passwd' } });
    const read = await readSyncRecords(io, link, null);
    expect(read.records.size).toBe(0);
    expect(read.ignored).toEqual(['.livedoc/main/d1.json']);
  });
});

describe('recordTree', () => {
  it('writes a record only when its bytes change, and removes it with its empty directories', async () => {
    const io = fakeIo();
    const tree = recordTree(io, link);
    const r = rec('d1', 'a.fodt');
    expect(await tree.write(null, r)).toBe(true);
    expect(await io.files.read('/repo/.livedoc/main/d1.json')).toBe(SyncRecord.text(r));
    expect(await tree.write(null, r)).toBe(false);
    await tree.write(null, rec('d2', 'b.fodt'));
    await tree.remove(null, 'd1');
    expect(await io.files.read('/repo/.livedoc/main/d1.json')).toBeNull();
    expect(await io.files.list('/repo/.livedoc/main')).toEqual([{ name: 'd2.json', kind: 'file' }]);
    await tree.remove(null, 'd2');
    // Removing a record that is not there changes nothing.
    await tree.remove(null, 'd2');
    expect(await io.files.list('/repo/.livedoc')).toBeNull();
  });

  it('never writes through a symbolic link out of .livedoc', async () => {
    for (const [from, to] of [
      ['/repo/.livedoc/main', '/elsewhere'],
      ['/repo/.livedoc', '/elsewhere'],
    ]) {
      const io = fakeIo({ links: { [from!]: to! } });
      await expect(recordTree(io, link).write(null, rec('d1', 'a.fodt'))).rejects.toBeInstanceOf(
        CliError,
      );
    }
  });
});
