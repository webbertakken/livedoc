import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LONGEST_RUN_MS, openRunFolder } from './run-folder.js';

// docs/specs/003-system-architecture/testing.md "A run's temporary folders go with the run".

describe('openRunFolder', () => {
  let machine;

  beforeEach(() => {
    machine = mkdtempSync(join(tmpdir(), 'machine-'));
    for (const name of ['TMPDIR', 'TEMP', 'TMP']) vi.stubEnv(name, machine);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(machine, { recursive: true, force: true });
  });

  const runsOf = () => readdirSync(machine).flatMap((parent) => readdirSync(join(machine, parent)));

  it('puts every temporary folder made during the run inside its own', () => {
    openRunFolder();

    const made = mkdtempSync(join(tmpdir(), 'pdf-objects-'));

    expect(readdirSync(machine)).toHaveLength(1);
    expect(made.startsWith(join(machine, 'livedoc-tests-'))).toBe(true);
  });

  it('removes the folder and all it holds when the run closes', () => {
    const close = openRunFolder();
    writeFileSync(join(mkdtempSync(join(tmpdir(), 'pdf-objects-')), 'page.ppm'), 'P6');

    close();

    expect(runsOf()).toEqual([]);
    expect(tmpdir()).toBe(machine);
  });

  it('unsets a variable that was not set before the run', () => {
    vi.stubEnv('TEMP', undefined);

    openRunFolder()();

    expect(process.env).not.toHaveProperty('TEMP');
  });

  it('leaves the folder of a run still going', () => {
    openRunFolder();
    const first = tmpdir();
    vi.stubEnv('TMPDIR', machine);

    openRunFolder()();

    expect(existsSync(first)).toBe(true);
  });

  it('removes what a killed run left, once it is older than any run lasts', () => {
    const closeFirst = openRunFolder();
    const parent = join(tmpdir(), '..');
    closeFirst();
    const killed = join(parent, 'run-killed');
    mkdirSync(killed);
    const longAgo = new Date(Date.now() - LONGEST_RUN_MS - 1_000);
    utimesSync(killed, longAgo, longAgo);

    openRunFolder();

    expect(existsSync(killed)).toBe(false);
  });
});
