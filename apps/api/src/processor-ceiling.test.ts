// Every Worker with code of its own ends a request that works too long (docs/specs/016-platform/processor-time.md
// "What a request may take"): without a ceiling of its own Cloudflare lets one work for 30 seconds.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parse } from 'smol-toml';
import { describe, expect, it } from 'vitest';

const APPS = path.resolve(import.meta.dirname, '../..');
const CLOUDFLARE_DEFAULT_MS = 30_000;

type WorkerConfig = { main?: string; limits?: { cpu_ms?: number } };

const workers = readdirSync(APPS, { recursive: false, encoding: 'utf8' }).flatMap((app) => {
  try {
    const config = parse(readFileSync(path.join(APPS, app, 'wrangler.toml'), 'utf8'));
    return 'main' in config ? [{ app, config: config as WorkerConfig }] : [];
  } catch {
    // Not a Worker: an app without a wrangler.toml.
    return [];
  }
});

describe('the processor time a request may take', () => {
  it('has a ceiling in every Worker', () => {
    expect(workers.map(({ app }) => app)).toEqual(expect.arrayContaining(['api', 'mcp', 'router']));
    for (const { app, config } of workers) {
      expect(config.limits?.cpu_ms, app).toBeGreaterThan(0);
      expect(config.limits?.cpu_ms, app).toBeLessThan(CLOUDFLARE_DEFAULT_MS);
    }
  });
});
