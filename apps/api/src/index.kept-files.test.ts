import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { blobKeyOf, FILE_PART_BYTES } from '@livedoc/document';
import { testFilesBucket, type TestFilesBucket } from './blob-store/test-files-bucket';
import { claimBlob } from './db';
import worker from './index';
import { sqliteD1, type SqliteD1 } from './test-sqlite-d1';

// The file storage an owner, a network and all guests share (docs/specs/006-document/blob-store.md "Usage and the
// allowance", docs/specs/016-platform/kept-bytes.md), asked of the whole worker.

const ORIGIN = 'https://docs.test';
const FILE = 100_000;

let db: SqliteD1;
let bucket: TestFilesBucket;
beforeEach(() => {
  for (const level of ['info', 'warn', 'log', 'error'] as const)
    vi.spyOn(console, level).mockImplementation(() => {});
  bucket = testFilesBucket();
  db = sqliteD1({
    BETTER_AUTH_SECRET: 's'.repeat(40),
    APP_BASE_URL: ORIGIN,
    FILES: bucket,
    FILE_MAX_BYTES_PER_OWNER: String(10 * FILE),
    FILE_MAX_BYTES_PER_GUEST: String(3 * FILE),
  });
});
afterEach(() => vi.restoreAllMocks());

type Caller = Record<string, string>;

async function ask(caller: Caller, method: string, path: string, bytes?: Uint8Array<ArrayBuffer>) {
  const pending: Promise<unknown>[] = [];
  const response = await worker.fetch(
    new Request(`${ORIGIN}/api${path}`, {
      method,
      headers: { ...caller, ...(bytes && { 'Content-Length': String(bytes.byteLength) }) },
      ...(bytes && { body: bytes }),
    }),
    db.env,
    {
      waitUntil: (work: Promise<unknown>) => void pending.push(work),
    } as unknown as ExecutionContext,
  );
  await Promise.all(pending);
  return { status: response.status, json: await response.json<Record<string, unknown>>() };
}

async function visitor(address = '198.51.100.7'): Promise<Caller> {
  const network = { 'CF-Connecting-IP': address };
  const { json } = await ask(network, 'POST', '/guest-id');
  return { ...network, 'X-Owner-Id': String(json.ownerId), 'X-Owner-Sig': String(json.ownerSig) };
}

const file = (n: number): Uint8Array<ArrayBuffer> => {
  const bytes = new Uint8Array(FILE).fill(7);
  new DataView(bytes.buffer).setUint32(0, n);
  return bytes;
};
const send = async (caller: Caller, n: number) => {
  const bytes = file(n);
  return ask(caller, 'PUT', `/files/${await blobKeyOf(bytes)}`, bytes);
};
const setLimit = (column: string, value: number) =>
  db.sql.prepare(`UPDATE kept_limits SET ${column} = ? WHERE store = 'files'`).run(value);

describe('files sent at the same moment', () => {
  it('share the owner’s allowance, a guest’s smaller than an account’s', async () => {
    const guest = await visitor();
    const answers = await Promise.all(Array.from({ length: 12 }, (_, n) => send(guest, n)));
    expect(answers.filter((a) => a.status === 201)).toHaveLength(3);
    expect(answers.filter((a) => a.json.error === 'usage_exceeded')).toHaveLength(9);
    expect(bucket.objects.size).toBe(3);
    expect((await ask(guest, 'GET', '/files')).json).toEqual({
      bytes: 3 * FILE,
      blobs: 3,
      allowanceBytes: 3 * FILE,
    });
  });

  it('share it with files that come in parts, whose room is taken as they begin', async () => {
    const guest = await visitor();
    setLimit('network_day_bytes', 100 * FILE_PART_BYTES);
    db.env.FILE_MAX_BYTES_PER_GUEST = String(3 * FILE_PART_BYTES);
    const begun = await Promise.all(
      Array.from({ length: 8 }, async (_, n) =>
        ask(guest, 'POST', `/files/${await blobKeyOf(file(n))}/uploads?size=${FILE_PART_BYTES}`),
      ),
    );
    expect(begun.filter((a) => a.status === 201)).toHaveLength(3);
    expect((await send(guest, 99)).json).toMatchObject({ error: 'usage_exceeded' });
    // Beginning again resumes, though the room left is none. Which three of the eight began is not ordered.
    const held = begun.findIndex((a) => a.status === 201);
    const first = await blobKeyOf(file(held));
    const again = await ask(guest, 'POST', `/files/${first}/uploads?size=${FILE_PART_BYTES}`);
    expect(again).toMatchObject({ status: 200, json: { upload: begun[held]!.json.upload } });
  });

  it('are of one size for one key: a second upload cannot name another', async () => {
    const guest = await visitor();
    const key = await blobKeyOf(file(1));
    expect((await ask(guest, 'POST', `/files/${key}/uploads?size=1000`)).status).toBe(201);
    expect((await ask(guest, 'POST', `/files/${key}/uploads?size=2000`)).json).toMatchObject({
      error: 'size_invalid',
    });
  });
});

describe('an upload in parts', () => {
  it('is not put together once the allowance has no room for it any more', async () => {
    const guest = await visitor();
    const bytes = file(1);
    const key = await blobKeyOf(bytes);
    const begun = await ask(guest, 'POST', `/files/${key}/uploads?size=${FILE}`);
    const upload = `/files/${key}/uploads/${String(begun.json.upload)}`;
    expect((await ask(guest, 'PUT', `${upload}/parts/1`, bytes)).status).toBe(200);
    db.env.FILE_MAX_BYTES_PER_GUEST = String(FILE - 1);
    expect(await ask(guest, 'POST', `${upload}/complete`)).toMatchObject({
      status: 403,
      json: { error: 'usage_exceeded', leftBytes: FILE - 1 },
    });
    db.env.FILE_MAX_BYTES_PER_GUEST = String(FILE);
    expect((await ask(guest, 'POST', `${upload}/complete`)).status).toBe(201);
  });
});

describe('a file whose bytes never came', () => {
  it('gives its room back within the hour', async () => {
    const guest = await visitor();
    const hourAgo = Date.now() - 61 * 60_000;
    for (let n = 0; n < 3; n++)
      await claimBlob(db.env, guest['X-Owner-Id']!, await blobKeyOf(file(n)), FILE, null, hourAgo);
    expect((await send(guest, 9)).status).toBe(201);
  });
});

describe('the files of many visitors', () => {
  it('share the day of their network, and a day for all of them', async () => {
    setLimit('network_day_bytes', 4 * FILE);
    setLimit('guests_day_bytes', 6 * FILE);
    const answers = [];
    for (const [address, count] of [
      ['198.51.100.7', 3],
      ['198.51.100.8', 3],
      ['203.0.113.9', 3],
    ] as const) {
      const guest = await visitor(address);
      for (let n = 0; n < count; n++) answers.push(await send(guest, n));
    }
    expect(answers.map((a) => a.json.reason ?? a.status)).toEqual([
      ...[201, 201, 201],
      ...[201, 'network', 'network'],
      ...[201, 201, 'crowd'],
    ]);
  });
});
