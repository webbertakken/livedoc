import { existsSync, globSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { dropMaps, gatherMaps } from '../../../scripts/reflex-maps.mjs';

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
