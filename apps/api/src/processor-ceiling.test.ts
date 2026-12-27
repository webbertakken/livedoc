// Every Worker with code of its own ends a request that works too long (docs/specs/016-platform/processor-time.md
// "What a request may take"): without a ceiling of its own Cloudflare lets one work for 30 seconds.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const APPS = path.resolve(import.meta.dirname, '../..');
const CLOUDFLARE_DEFAULT_MS = 30_000;

const workers = readdirSync(APPS)
  .flatMap((app) => [
    { app, file: path.join(APPS, app, 'wrangler.toml') },
    { app: 'pdf-reader', file: path.join(APPS, app, 'pdf-reader.toml') },
  ])
  .filter(({ file }) => existsSync(file))
  .map(({ app, file }) => ({ app, config: readFileSync(file, 'utf8') }))
  .filter(({ config }) => /^main = /m.test(config));

describe('the processor time a request may take', () => {
  it('has a ceiling in every Worker', () => {
    expect(workers.map(({ app }) => app)).toEqual(
      expect.arrayContaining(['api', 'mcp', 'pdf-reader', 'router']),
    );
    for (const { app, config } of workers) {
      const ceiling = /^\[limits\]\ncpu_ms = ([\d_]+)$/m.exec(config)?.[1]?.replaceAll('_', '');
      expect(Number(ceiling), app).toBeGreaterThan(0);
      expect(Number(ceiling), app).toBeLessThan(CLOUDFLARE_DEFAULT_MS);
    }
  });
});
