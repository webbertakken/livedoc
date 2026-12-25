import { describe, expect, it } from 'vitest';
import type { BlobKey } from '@livedoc/document';
import { claimBlob } from '../db';
import { sqliteD1 } from '../test-sqlite-d1';
import { allowanceLeft, filesAllowance } from './allowance';

// docs/specs/006-document/blob-store.md "Getting bytes in": the allowance is the deployment's.

const ADA = 'acct_AAAAAAAAAAAAAAAAAAAAAAAA';
const key = (letter: string) => letter.repeat(64) as BlobKey;

describe('the file allowance', () => {
  it('is an account’s or a guest’s, and the owner’s where a guest has none of their own', () => {
    const both = { FILE_MAX_BYTES_PER_OWNER: '100', FILE_MAX_BYTES_PER_GUEST: '20' };
    expect(filesAllowance(both, ADA)).toBe(100);
    expect(filesAllowance(both, 'guest')).toBe(20);
    expect(filesAllowance({ FILE_MAX_BYTES_PER_OWNER: '100' }, 'guest')).toBe(100);
    expect(filesAllowance({}, ADA)).toBeNull();
  });

  it('counts what is on its way but for the file asked about, and is never under zero', async () => {
    const { env } = sqliteD1({ FILE_MAX_BYTES_PER_OWNER: '100' });
    expect(await claimBlob(env, ADA, key('a'), 60, 100, Date.now())).not.toBeNull();
    expect(await claimBlob(env, ADA, key('b'), 60, 100, Date.now())).toBeNull();
    expect(await allowanceLeft(env, ADA)).toBe(40);
    expect(await allowanceLeft(env, ADA, key('a'))).toBe(100);
    await claimBlob(env, ADA, key('c'), 60, null, Date.now());
    expect(await allowanceLeft(env, ADA)).toBe(0);
    expect(await allowanceLeft({ DB: env.DB }, ADA)).toBeNull();
  });
});
