import { describe, expect, it } from 'vitest';
import { SYNC_RECORD_MAX_BYTES } from './constants';
import { SyncRecord } from './sync-record';

// docs/specs/027-repositories/native-files.md "The sync record": one small committed file per document and branch,
// one line of JSON in a fixed key order, validated before it is trusted.

const HASH = `sha256:${'9f'.repeat(32)}`;
const record: SyncRecord = {
  path: 'tools/pm2.fodt',
  document: 'doc_3h9x2a',
  tab: '0b34',
  rev: 41,
  hash: HASH,
};

describe('SyncRecord.text', () => {
  it('writes one line in the spec’s key order, ending in a newline', () => {
    expect(SyncRecord.text(record)).toBe(
      `{"path":"tools/pm2.fodt","document":"doc_3h9x2a","tab":"0b34","rev":41,"hash":"${HASH}"}\n`,
    );
  });

  it('writes the branch and git only when present, in their places', () => {
    const text = SyncRecord.text({ ...record, git: 'out', branch: 'feature/x' });
    expect(text).toBe(
      `{"path":"tools/pm2.fodt","document":"doc_3h9x2a","tab":"0b34","branch":"feature/x","rev":41,"hash":"${HASH}","git":"out"}\n`,
    );
  });

  it('writes equal records as equal bytes, whatever order their keys were made in', () => {
    const shuffled = {
      hash: HASH,
      rev: 41,
      tab: '0b34',
      document: 'doc_3h9x2a',
      path: 'tools/pm2.fodt',
    };
    expect(SyncRecord.text(shuffled)).toBe(SyncRecord.text(record));
  });
});

describe('SyncRecord.parse', () => {
  it('reads back what it wrote', () => {
    for (const r of [record, { ...record, branch: 'feature/x', git: 'out' as const }])
      expect(SyncRecord.parse(SyncRecord.text(r), r.document)).toEqual({ ok: true, record: r });
  });

  it('reads a record reformatted by another tool', () => {
    const pretty = JSON.stringify(record, null, 2);
    expect(SyncRecord.parse(pretty, 'doc_3h9x2a')).toEqual({ ok: true, record });
  });

  it('refuses what is not JSON, or not an object', () => {
    expect(SyncRecord.parse('{"path":', 'doc_3h9x2a')).toEqual({ ok: false, reason: 'json' });
    expect(SyncRecord.parse('[1]', 'doc_3h9x2a')).toEqual({ ok: false, reason: 'shape' });
  });

  it('refuses a key missing, of the wrong type, or unknown', () => {
    const variants: unknown[] = [
      { ...record, rev: undefined },
      { ...record, rev: '41' },
      { ...record, rev: -1 },
      { ...record, rev: 1.5 },
      { ...record, tab: '' },
      { ...record, hash: 'md5:abc' },
      { ...record, git: 'in' },
      { ...record, branch: '' },
      { ...record, extra: 1 },
    ];
    for (const v of variants)
      expect(SyncRecord.parse(JSON.stringify(v), 'doc_3h9x2a')).toEqual({
        ok: false,
        reason: 'shape',
      });
  });

  it('refuses a record whose document is not the one its file is named after', () => {
    expect(SyncRecord.parse(SyncRecord.text(record), 'doc_other')).toEqual({
      ok: false,
      reason: 'document',
    });
  });

  it('refuses a path that leaves the link’s dir, or names a dot or generated file', () => {
    const paths = [
      '',
      '/etc/passwd',
      '../outside.fodt',
      'a/../../b.fodt',
      'a//b.fodt',
      './a.fodt',
      'a\\b.fodt',
      '.git/config',
      'notes/.hidden.fodt',
      'a/b.livedoc.json',
      'a/b.livedoc.md',
      'a/b.livedoc.svg',
      'INDEX.md',
      'a/b\u0007.fodt',
    ];
    for (const path of paths)
      expect(SyncRecord.parse(SyncRecord.text({ ...record, path }), 'doc_3h9x2a')).toEqual({
        ok: false,
        reason: 'path',
      });
  });

  it('refuses a branch that is no git branch name', () => {
    for (const branch of ['/x', 'x/', 'a//b', 'a/../b', '.hidden', 'a b', 'a~b'])
      expect(SyncRecord.parse(SyncRecord.text({ ...record, branch }), 'doc_3h9x2a')).toEqual({
        ok: false,
        reason: 'shape',
      });
  });

  it('refuses a record past its size before reading it', () => {
    const big = SyncRecord.text({ ...record, path: `${'a'.repeat(SYNC_RECORD_MAX_BYTES)}.fodt` });
    expect(SyncRecord.parse(big, 'doc_3h9x2a')).toEqual({ ok: false, reason: 'size' });
  });
});

describe('SyncRecord.pathOf', () => {
  it('puts main’s records under main/ and a branch’s under its name, `/` as a directory', () => {
    expect(SyncRecord.pathOf(null, 'doc_3h9x2a')).toBe('.livedoc/main/doc_3h9x2a.json');
    expect(SyncRecord.pathOf('feature/x', 'doc_3h9x2a')).toBe(
      '.livedoc/branches/feature/x/doc_3h9x2a.json',
    );
  });

  it('names a file only with an id’s name-safe characters', () => {
    expect(SyncRecord.pathOf(null, '../x')).toBe('.livedoc/main/---x.json');
  });
});

describe('SyncRecord.hashOf', () => {
  it('is sha256: and the hex of the bytes', async () => {
    expect(await SyncRecord.hashOf(new TextEncoder().encode('abc'))).toBe(
      'sha256:ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });
});
