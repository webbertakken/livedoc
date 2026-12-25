import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { putBugScreenshot } from '../bug-reports/screenshots';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import { deleteAccount, migrateOwnerId } from './account';
import { snapshotKeys } from './snapshot-keys';

// Every bucket that holds something a person put there, and that it goes with their account, whoever they were when they
// put it there (docs/specs/015-api/api.md "Owner-keyed data"). account-owner-columns.test.ts does this for D1. The
// ledger is checked against the bindings of the worker, so a new bucket fails here until it is classified.

const ACCOUNT = 'user_ann';
const GUEST = '0f8fad5b-d9cb-469f-a165-70867728950e';
const OTHER = 'user_ben';
const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

type Bucket = Map<string, unknown>;
type World = { db: SqliteD1; buckets: Record<string, Bucket> };
type Put = (world: World, owner: string) => Promise<void> | void;

const insert = (db: SqliteD1, table: string, row: Record<string, string | number>) =>
  db.sql
    .prepare(
      `INSERT INTO ${table} (${Object.keys(row).join(', ')}) VALUES (${Object.keys(row)
        .map(() => '?')
        .join(', ')})`,
    )
    .run(...Object.values(row));

// What a person can put in each bucket. Each puts the same bytes for everyone, so somebody who sent them both as a
// guest and with the account is among the cases.
const PUTS: Record<string, Record<string, Put>> = {
  IMAGES: {
    'a picture of the gallery': ({ db, buckets }, owner) => {
      insert(db, 'images', {
        id: `img-${owner}`,
        owner_id: owner,
        sha256: 'a'.repeat(64),
        content_type: 'image/png',
        byte_size: 1,
        width: 1,
        height: 1,
        created_at: 1,
      });
      buckets.IMAGES!.set(`img-${owner}`, '');
    },
    'the pictures of a document': ({ db, buckets }, owner) => {
      insert(db, 'documents', {
        id: `d-${owner}`,
        owner_id: owner,
        name: 'D',
        saved_at: 1,
        created_at: 1,
      });
      for (const key of snapshotKeys(`d-${owner}`)) buckets.IMAGES!.set(key, '');
    },
  },
  FILES: {
    'a stored file': ({ db, buckets }, owner) => {
      const object = `${owner}/${'b'.repeat(64)}.00000000`;
      insert(db, 'blobs', {
        owner_id: owner,
        key: 'b'.repeat(64),
        size: 1,
        object,
        claimed_at: 1,
        stored_at: 1,
      });
      buckets.FILES!.set(object, '');
    },
  },
  BUG_SCREENSHOTS: {
    'a screenshot of a bug report': async ({ db }, owner) => {
      const reporter = { kind: owner === GUEST ? 'guest' : 'account', id: owner } as const;
      const put = await putBugScreenshot(db.env, reporter, { contentType: 'image/png', data: PNG });
      expect(put.kind).toBe('stored');
    },
  },
};

function world(): World {
  const db = sqliteD1();
  const buckets = Object.fromEntries(Object.keys(PUTS).map((name) => [name, new Map()]));
  const r2 = (objects: Bucket) => ({
    put: async (key: string, value: unknown) => void objects.set(key, value),
    delete: async (keys: string | string[]) => {
      const list = [keys].flat();
      if (list.length > 1000) throw new Error('R2 deletes at most 1000 keys in a call');
      for (const key of list) objects.delete(key);
    },
    list: async ({ prefix = '' }: { prefix?: string } = {}) => ({
      truncated: false,
      objects: [...objects.keys()].filter((key) => key.startsWith(prefix)).map((key) => ({ key })),
    }),
  });
  Object.assign(
    db.env,
    Object.fromEntries(Object.entries(buckets).map(([name, objects]) => [name, r2(objects)])),
  );
  for (const id of [ACCOUNT, OTHER])
    insert(db, 'participants', { id, name: id, color: '#000000', created_at: 1 });
  return { db, buckets };
}

const cases = Object.entries(PUTS).flatMap(([bucket, puts]) =>
  Object.entries(puts).map(([what, put]) => ({ bucket, what, put })),
);

describe('deleteAccount empties every bucket of what the person put there', () => {
  it('knows every bucket the worker is bound to', () => {
    const config = readFileSync(
      fileURLToPath(new URL('../../wrangler.toml', import.meta.url).href),
      'utf8',
    );
    const bound = [...config.matchAll(/\[\[(?:env\.\w+\.)?r2_buckets\]\]\s+binding = "(\w+)"/g)];
    expect([...new Set(bound.map(([, name]) => name))].sort()).toEqual(Object.keys(PUTS).sort());
  });

  describe.each(cases)('$bucket: $what', ({ bucket, put }) => {
    const left = ({ buckets }: World) => [...buckets[bucket]!.keys()];

    it.each([
      ['with the account', [ACCOUNT]],
      ['as a guest who then signed up', [GUEST]],
      ['both as a guest and with the account', [GUEST, ACCOUNT]],
    ])('put there %s', async (_when, owners) => {
      const w = world();
      for (const owner of owners) await put(w, owner);
      expect(left(w)).not.toEqual([]);
      if (owners.includes(GUEST)) await migrateOwnerId(w.db.env, GUEST, ACCOUNT);
      await deleteAccount(w.db.env, ACCOUNT);
      expect(left(w)).toEqual([]);
    });

    it("leaves somebody else's", async () => {
      const w = world();
      await put(w, OTHER);
      const before = left(w);
      await put(w, ACCOUNT);
      await deleteAccount(w.db.env, ACCOUNT);
      expect(left(w)).toEqual(before);
    });
  });

  it('deletes a gallery larger than one call to the bucket takes', async () => {
    const { db, buckets } = world();
    for (let i = 0; i < 1001; i++) {
      const image = { id: `i${i}`, owner_id: ACCOUNT, sha256: `${i}`, content_type: 'image/png' };
      insert(db, 'images', { ...image, byte_size: 1, width: 1, height: 1, created_at: 1 });
      buckets.IMAGES!.set(`i${i}`, '');
    }
    await deleteAccount(db.env, ACCOUNT);
    expect(buckets.IMAGES!.size).toBe(0);
  });

  // One browser, two accounts: what its guest id left behind may be the other account's, whose documents show it.
  it('leaves a guest picture that another account may hold', async () => {
    const w = world();
    const put = PUTS.IMAGES!['a picture of the gallery']!;
    for (const owner of [GUEST, ACCOUNT]) await put(w, owner);
    await migrateOwnerId(w.db.env, GUEST, ACCOUNT);
    insert(w.db, 'owner_aliases', { owner_id: OTHER, alias_id: GUEST, created_at: 1 });
    await deleteAccount(w.db.env, ACCOUNT);
    expect([...w.buckets.IMAGES!.keys()]).toEqual([`img-${GUEST}`]);
  });
});
