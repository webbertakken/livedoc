import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { readBuild } from '../../../scripts/preview-build.mjs';
import { PREVIEW_APPS } from '../../../scripts/preview-config.mjs';

// docs/specs/016-platform/preview-deployments.md "Built without a key": the build is a stranger's, so main deploys the
// known parts of it, plain files all.

let folder: string;

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'preview-build-'));
  for (const app of PREVIEW_APPS) {
    mkdirSync(join(folder, app, 'assets', '.well-known'), { recursive: true });
    writeFileSync(join(folder, app, 'wrangler.toml'), `name = "docs-nu-${app}"`);
    writeFileSync(join(folder, app, 'assets', '.well-known', 'security.txt'), '');
  }
});

afterEach(() => rmSync(folder, { recursive: true, force: true }));

describe('readBuild', () => {
  it('reads the config of every app a preview runs', () => {
    const build = readBuild(folder);

    expect([...build.keys()]).toEqual(PREVIEW_APPS);
    expect(build.get('api')).toEqual({
      built: join(folder, 'api'),
      config: { name: 'docs-nu-api' },
    });
  });

  it('refuses a link, which could put a file of the machine on the preview', () => {
    symlinkSync('/etc/hostname', join(folder, 'help', 'assets', 'note.txt'));

    expect(() => readBuild(folder)).toThrow(/help\/assets\/note\.txt/);
  });

  it('refuses a link in the place of an app', () => {
    rmSync(join(folder, 'help'), { recursive: true });
    symlinkSync(join(folder, 'live'), join(folder, 'help'));

    expect(() => readBuild(folder)).toThrow(/help/);
  });

  it.each(['.env', 'package.json', 'wrangler.json'])('refuses a %s beside the config', (file) => {
    writeFileSync(join(folder, 'api', file), '');

    expect(() => readBuild(folder)).toThrow(file);
  });

  it('refuses an app it does not know', () => {
    mkdirSync(join(folder, 'mcp', 'worker'), { recursive: true });

    expect(() => readBuild(folder)).toThrow(/mcp/);
  });

  it('refuses a build that lacks an app', () => {
    rmSync(join(folder, 'live'), { recursive: true });

    expect(() => readBuild(folder)).toThrow(/live/);
  });
});
