// docs/specs/035-pdf-documents/performance.md "A try leaves a mark", "Counted for the asker" and "Where the engine
// runs": the one way to the reader marks the file before the reader has it, and takes its time from whoever asks.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BlobKey } from '@livedoc/document';
import * as workers from '../test-cloudflare-workers';
import { testFilesBucket } from '../blob-store/test-files-bucket';
import { sqliteD1, type SqliteD1 } from '../test-sqlite-d1';
import { askPdfReader } from './ask-reader';
import type { PdfReader } from './pdf-reader';
import {
  forgetReaderCosts,
  pdfAskerOf,
  READER_UNIT_MS,
  READER_UNITS_MAX,
  type PdfAsker,
} from './reader-time';
import {
  beginTry,
  deleteOldReaderTries,
  failTry,
  PDF_READER_TRIES_MAX,
  PDF_READER_TRY_MS,
  type PdfWork,
} from './reader-tries';

const BLOB = 'a'.repeat(64) as BlobKey;
const OTHER = 'b'.repeat(64) as BlobKey;
const ASKER: PdfAsker = 'network:192.0.2.0/24';

let db: SqliteD1;

const marks = async () =>
  (await db.env.DB.prepare('SELECT blob, failed FROM pdf_reader_tries').all()).results;
const asking = <T extends { ok: true } | { ok: false; refusal: string; found: string }>(
  answer: () => Promise<T>,
  asker: PdfAsker | null = null,
  blob = BLOB,
  work: PdfWork = 'read',
) => askPdfReader(db.env, { blob, asker, work }, answer);
const fine = async () => ({ ok: true }) as const;
const ends = () => Promise.reject(new Error('Worker exceeded memory limit.'));

beforeEach(() => {
  db = sqliteD1();
  db.env.PDF_READER = {} as PdfReader;
  forgetReaderCosts();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('a try of a file', () => {
  it('is marked while the reader has it, and leaves nothing once it answered', async () => {
    let meanwhile: unknown;
    await asking(async () => {
      meanwhile = await marks();
      return { ok: true };
    });
    expect(meanwhile).toEqual([{ blob: BLOB, failed: 0 }]);
    expect(await marks()).toEqual([]);
    const refused = { ok: false, refusal: 'pdf_protected', found: 'engine' } as const;
    expect(await asking(async () => refused)).toEqual(refused);
    expect(await marks()).toEqual([]);
  });

  it('is not made a third time where two ended the reader, by whomever', async () => {
    for (let time = 0; time < PDF_READER_TRIES_MAX; time += 1)
      expect(await asking(ends)).toMatchObject({ refusal: 'pdf_reader_failed' });
    const asked = vi.fn(fine);
    expect(await asking(asked, ASKER)).toMatchObject({ refusal: 'pdf_stops_reader' });
    expect(asked).not.toHaveBeenCalled();
    expect(await asking(asked, ASKER, OTHER)).toEqual({ ok: true });
    // What cannot be read may be drawn, and the other way round.
    expect(await asking(asked, ASKER, BLOB, 'draw')).toEqual({ ok: true });
  });

  it('counts where the engine failed and its Worker stood', async () => {
    const failed = async () =>
      ({ ok: false, refusal: 'pdf_reader_failed', found: 'RuntimeError' }) as const;
    await asking(failed);
    await asking(failed);
    expect(await asking(fine)).toMatchObject({ refusal: 'pdf_stops_reader' });
  });

  /** Tries whose askers are gone, long enough ago that none can still be running. */
  const askersGone = async () => {
    for (let time = 0; time < PDF_READER_TRIES_MAX; time += 1)
      await beginTry(db.env, BLOB, 'read', Date.now() - PDF_READER_TRY_MS - 1, true);
  };

  it('says nothing of the file where only its asker is gone: the reader’s end would have been seen', async () => {
    await askersGone();
    expect(await asking(fine)).toEqual({ ok: true });
  });

  it('counts where the engine ran in the asker itself, which ended with it', async () => {
    await askersGone();
    delete db.env.PDF_READER;
    db.env.FILES = testFilesBucket();
    const asked = vi.fn(fine);
    expect(await asking(asked)).toMatchObject({ refusal: 'pdf_stops_reader' });
    expect(asked).not.toHaveBeenCalled();
  });

  it('holds nobody back while it may still be answered: many read one file at once', async () => {
    delete db.env.PDF_READER;
    db.env.FILES = testFilesBucket();
    for (let time = 0; time < PDF_READER_TRIES_MAX; time += 1)
      await beginTry(db.env, BLOB, 'read', Date.now(), true);
    expect(await asking(fine)).toEqual({ ok: true });
  });

  it('runs on when its asker leaves, so that it settles its own mark', async () => {
    const kept = vi.spyOn(workers, 'waitUntil');
    await asking(fine, ASKER);
    expect(kept).toHaveBeenCalledOnce();
    await kept.mock.calls[0]![0];
    expect(await marks()).toEqual([]);
  });

  it('is forgotten with the engine it was made by', async () => {
    const id = await beginTry(db.env, BLOB, 'read', 1, true);
    await failTry(db.env, id!);
    expect(await deleteOldReaderTries(db.env, 1)).toBe(0);
    await db.env.DB.prepare("UPDATE pdf_reader_tries SET engine = 'an earlier one'").run();
    expect(await deleteOldReaderTries(db.env, 1)).toBe(1);
  });
});

describe('the reader’s time', () => {
  /** A limiter that gives `units` a minute to each key. */
  const limiter = (units: number) => {
    const taken = new Map<string, number>();
    db.env.PDF_READER_RATE_LIMITER = {
      limit: async ({ key }) => {
        taken.set(key, (taken.get(key) ?? 0) + 1);
        return { success: taken.get(key)! <= units };
      },
    };
    return taken;
  };
  const working = (ms: number) => async () => {
    vi.setSystemTime(Date.now() + ms);
    return { ok: true } as const;
  };

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
  });

  it('is taken from whoever asks, and stops who has none left', async () => {
    const taken = limiter(10);
    expect(await asking(working(8 * READER_UNIT_MS), ASKER)).toEqual({ ok: true });
    expect(taken.get(ASKER)).toBe(9);
    const asked = vi.fn(fine);
    expect(await asking(asked, ASKER)).toMatchObject({ refusal: 'rate_limited' });
    expect(asked).not.toHaveBeenCalled();
    expect(await asking(fine, 'network:198.51.100.0/24')).toEqual({ ok: true });
  });

  it('is taken before a file is read whose time is known, so that many at once are held', async () => {
    const taken = limiter(1_000);
    await asking(working(20 * READER_UNIT_MS), ASKER);
    await asking(fine, ASKER);
    expect(taken.get(ASKER)).toBe(21 + 21);
  });

  it('is bounded for one read, and counted for nobody where nobody asks', async () => {
    const taken = limiter(1_000);
    await asking(working(1_000_000), ASKER);
    expect(taken.get(ASKER)).toBe(1 + READER_UNITS_MAX);
    await asking(working(1_000_000));
    expect([...taken.keys()]).toEqual([ASKER]);
  });

  it('names a network, or the token of a Worker of ours that has no address', () => {
    const from = (ip: string | null) =>
      new Request('https://docs.nu/api', ip ? { headers: { 'CF-Connecting-IP': ip } } : {});
    const token = { id: 'tok' };
    expect(pdfAskerOf({ request: from('192.0.2.7'), token })).toBe('network:192.0.2.0/24');
    expect(pdfAskerOf({ request: from(null), token })).toBe('token:tok');
    expect(pdfAskerOf({ request: from(null) })).toBe('network:anonymous');
  });
});

describe('a host without the reader’s Worker', () => {
  it('reads nothing where it keeps no files', async () => {
    delete db.env.PDF_READER;
    delete (db.env as { FILES?: unknown }).FILES;
    expect(await asking(fine)).toMatchObject({ refusal: 'files_unavailable' });
  });
});
