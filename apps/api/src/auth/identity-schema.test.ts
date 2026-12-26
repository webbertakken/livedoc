import { copyFileSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { pendingIdentitySql } from './identity-schema';

const MIGRATIONS = fileURLToPath(new URL('../../migrations', import.meta.url).href);

// The schema check better-auth would run on every request runs here instead (src/auth/identity.ts). A failure
// means better-auth wants tables or columns no migration has: run `bun scripts/identity-schema.mts <name>`.
describe('identity schema', () => {
  it('is in step with better-auth', async () => {
    expect(await pendingIdentitySql(MIGRATIONS)).toBe('');
  });

  it('compiles the missing tables when the migrations stop before them', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'identity-schema-'));
    try {
      const files = readdirSync(MIGRATIONS).sort();
      const identity = files.findIndex((file) => file.endsWith('_identity.sql'));
      expect(identity).toBeGreaterThan(0);
      // Later migrations may read the identity tables, so leaving out that one file alone would not replay.
      for (const file of files.slice(0, identity))
        copyFileSync(join(MIGRATIONS, file), join(dir, file));
      expect(await pendingIdentitySql(dir)).toContain('create table "identity_users"');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
