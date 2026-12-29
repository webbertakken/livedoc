import { existsSync, globSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decode, encode } from '@jridgewell/sourcemap-codec';
import {
  dropMaps,
  gatherMaps,
  gatherWorkerMaps,
  linesOfOurs,
} from '../../../scripts/reflex-maps.mjs';

// docs/specs/017-telemetry/reflex.md "Lines of our code".

function exportOf(...files: string[]): string {
  const out = mkdtempSync(join(tmpdir(), 'reflex-maps-'));
  for (const file of files) {
    mkdirSync(join(out, file, '..'), { recursive: true });
    writeFileSync(join(out, file), file);
  }
  return out;
}

const CHUNKS = '_next/static/chunks';

describe('the source maps of a release', () => {
  it('lie where a browser knows their scripts', () => {
    const live = exportOf(`${CHUNKS}/a.js`, `${CHUNKS}/m.js.map`, 'index.html');
    const marketing = exportOf(`${CHUNKS}/b.js`, `${CHUNKS}/n.js.map`);
    const into = exportOf();

    const maps = gatherMaps(
      [
        { out: live, servedAt: 'live' },
        { out: marketing, servedAt: '' },
      ],
      into,
    );

    expect(maps).toBe(2);
    expect(globSync('**/*.{js,map,html}', { cwd: into }).sort()).toEqual([
      `${CHUNKS}/b.js`,
      `${CHUNKS}/n.js.map`,
      `live/${CHUNKS}/a.js`,
      `live/${CHUNKS}/m.js.map`,
    ]);
  });

  it('are taken out of what is served, and nothing else is', () => {
    const out = exportOf(`${CHUNKS}/a.js`, `${CHUNKS}/m.js.map`, `${CHUNKS}/a.css.map`);

    expect(dropMaps(out)).toBe(2);
    expect(existsSync(join(out, CHUNKS, 'a.js'))).toBe(true);
    expect(globSync('**/*.map', { cwd: out })).toEqual([]);
  });

  it('are none where an app was not built', () => {
    expect(gatherMaps([{ out: '/nowhere/out', servedAt: '' }], exportOf())).toBe(0);
    expect(dropMaps('/nowhere/out')).toBe(0);
  });
});

describe('the source map of a packed Worker', () => {
  const PACKED = {
    version: 3,
    sources: ['../src/a.ts', '../node_modules/hono/b.js'],
    sourcesContent: ['our code', 'their code'],
    names: ['aName'],
    mappings: encode([
      [
        [0, 0, 4, 2, 0],
        [9, 0, 4, 8],
        [12, 0, 5, 0],
        [20, 1, 7, 0],
        [30, 1, 8, 0],
        [40, 0, 5, 0],
      ],
      [],
      [[3]],
    ]),
  };

  it('keeps the line of our own code, and that a package begins', () => {
    const { mappings } = linesOfOurs(PACKED, (source) => source);

    expect(decode(mappings)).toEqual([[[0, 0, 4, 0], [12, 0, 5, 0], [20], [40, 0, 5, 0]], [], []]);
  });

  it('holds none of the code, and names our files alone', () => {
    const map = linesOfOurs(PACKED, (source) => source.replaceAll('../', 'apps/api/'));

    expect(map.sources).toEqual(['apps/api/src/a.ts', '']);
    expect(Object.keys(map).sort()).toEqual(['mappings', 'sources', 'version']);
  });

  it('lies beside those of the apps, with paths of the repository', () => {
    const root = exportOf('apps/api/dist/index.js');
    writeFileSync(join(root, 'apps/api/dist/index.js.map'), JSON.stringify(PACKED));
    const into = exportOf();

    const scripts = ['api/dist/index.js', 'mcp/dist/mcp-worker.js'];
    const maps = gatherWorkerMaps(
      scripts.map((script) => join(root, 'apps', script)),
      root,
      into,
    );

    expect(maps).toBe(1);
    expect(existsSync(join(into, 'index.js'))).toBe(true);
    expect(JSON.parse(readFileSync(join(into, 'index.js.map'), 'utf8'))).toMatchObject({
      sources: ['apps/api/src/a.ts', ''],
    });
  });
});
