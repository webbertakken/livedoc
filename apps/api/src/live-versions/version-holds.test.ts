// docs/specs/009-elements/images.md "What holds an image": what a kind's versions hold, read once a version.
import { describe, expect, it, vi } from 'vitest';
import type { DocumentEnv } from '../types';
import { sqliteD1 } from '../test-sqlite-d1';
import { versionHolds, versionsTold, type HoldingVersions } from './version-holds';

const NOTHING = new Uint8Array([0]);
const NO_DELETIONS = new Uint8Array([0, 0]);

function kindOver(states: Record<number, readonly Uint8Array[] | null>) {
  const holdsAt = vi.fn((stored: readonly Uint8Array[], versions: readonly Uint8Array[]) =>
    versions.map((_, i) => [`${stored[0]![0]}-${i}`]),
  );
  const kind: HoldingVersions = {
    tag: '[test]',
    tables: { versions: 'pdf_versions' },
    statesOf: (_env: DocumentEnv, _tabId: string, term: number) =>
      Promise.resolve(states[term] ?? null),
    holdsAt,
  };
  return { kind, holdsAt };
}

type Version = { seq: number; term: number };

function withVersions(...versions: Version[]) {
  const db = sqliteD1();
  db.sql.exec("INSERT INTO tabs (id, name, data, updated_at) VALUES ('t1', 'T', '{}', 1)");
  for (const version of versions) addVersion(db, version);
  return db;
}

function addVersion(db: ReturnType<typeof sqliteD1>, { seq, term }: Version) {
  db.sql
    .prepare(
      `INSERT INTO pdf_versions (tab_id, seq, id, kind, taken_at, state_vector, deletions, editors, deleted_by, bytes, term)
       VALUES ('t1', ?, ?, 'named', 1, ?, ?, '[]', '{}', 1, ?)`,
    )
    .run(seq, `v${seq}`, NOTHING, NO_DELETIONS, term);
}

describe('versionsTold', () => {
  it('reads each version from the state of its own term, and never twice', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => {});
    const db = withVersions({ seq: 1, term: 1 }, { seq: 2, term: 2 }, { seq: 3, term: 2 });
    const { kind, holdsAt } = kindOver({ 1: [Uint8Array.of(1)], 2: [Uint8Array.of(2)] });

    expect(await versionsTold(db.env, kind, 't1')).toBe(true);
    expect(await versionsTold(db.env, kind, 't1')).toBe(true);

    expect(holdsAt).toHaveBeenCalledTimes(2);
    addVersion(db, { seq: 4, term: 2 });
    expect(await versionsTold(db.env, kind, 't1')).toBe(true);
    expect(holdsAt.mock.calls.map(([, versions]) => versions.length)).toEqual([1, 2, 1]);
    expect((await versionHolds(db.env, kind.tables, 't1')).sort()).toEqual(['1-0', '2-0', '2-1']);
  });

  it('holds nothing for a version whose term kept no state', async () => {
    vi.spyOn(console, 'info').mockImplementation(() => {});
    const db = withVersions({ seq: 1, term: 1 });
    const { kind, holdsAt } = kindOver({});

    expect(await versionsTold(db.env, kind, 't1')).toBe(true);
    expect(holdsAt).not.toHaveBeenCalled();
    expect(await versionHolds(db.env, kind.tables, 't1')).toEqual([]);
  });

  it('says so, logged, when the state cannot be read', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const db = withVersions({ seq: 1, term: 1 });
    const { kind, holdsAt } = kindOver({ 1: [Uint8Array.of(1)] });
    holdsAt.mockImplementation(() => {
      throw new RangeError('unreadable');
    });

    expect(await versionsTold(db.env, kind, 't1')).toBe(false);
    expect(logged.mock.calls[0]![0]).toBe('[test] version-holds-failed tab=t1');
  });
});
